import { StandardFonts, rgb, degrees } from 'pdf-lib';
import { hexToRgb01 } from './pdf.js';

export const FONTS = {
  sans: { label: 'Sans', css: 'Helvetica, Arial, sans-serif', std: [StandardFonts.Helvetica, StandardFonts.HelveticaBold] },
  serif: { label: 'Serif', css: '"Times New Roman", Times, serif', std: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold] },
  mono: { label: 'Mono', css: '"Courier New", Courier, monospace', std: [StandardFonts.Courier, StandardFonts.CourierBold] },
};
export const LINE_HEIGHT = 1.2;

export const cssFont = (family, bold, size) => `${bold ? '700' : '400'} ${size}px ${FONTS[family]?.css || FONTS.sans.css}`;

const fontCache = new WeakMap();
export async function getFont(doc, family, bold) {
  if (!fontCache.has(doc)) fontCache.set(doc, {});
  const cache = fontCache.get(doc);
  const name = (FONTS[family] || FONTS.sans).std[bold ? 1 : 0];
  if (!cache[name]) cache[name] = await doc.embedFont(name);
  return cache[name];
}

/** Standard PDF fonts only cover Latin (WinAnsi). Detect text that needs the image fallback. */
export function canEncode(font, text) {
  try { font.encodeText(text); return true; } catch { return false; }
}

let measureCtx;
function ctx2d() {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  return measureCtx;
}

/** Browser font metrics so PDF output lines up with what the user saw on screen. */
export function metrics(family, bold, size) {
  const c = ctx2d();
  c.font = cssFont(family, bold, size);
  const m = c.measureText('Hg');
  const asc = m.fontBoundingBoxAscent ?? size * 0.8;
  const desc = m.fontBoundingBoxDescent ?? size * 0.2;
  const lh = size * LINE_HEIGHT;
  return { lh, baseline: (lh - (asc + desc)) / 2 + asc };
}

export function measureLines(lines, family, bold, size) {
  const c = ctx2d();
  c.font = cssFont(family, bold, size);
  return Math.max(1, ...lines.map((l) => c.measureText(l).width));
}

/** Render text into a transparent PNG (used for non-Latin text, e.g. Chinese). */
export function textToPng(lines, { family, bold, size, color }, scale = 4) {
  const w = measureLines(lines, family, bold, size);
  const { lh, baseline } = metrics(family, bold, size);
  const h = lh * lines.length;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * scale) + 2;
  canvas.height = Math.ceil(h * scale) + 2;
  const c = canvas.getContext('2d');
  c.scale(scale, scale);
  c.font = cssFont(family, bold, size);
  c.fillStyle = color;
  lines.forEach((l, i) => c.fillText(l, 0, i * lh + baseline));
  return { dataUrl: canvas.toDataURL('image/png'), w: canvas.width / scale, h: canvas.height / scale };
}

export const dataUrlToBytes = (url) => {
  const bin = atob(url.split(',')[1]);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

export async function embedImage(doc, dataUrl) {
  const bytes = dataUrlToBytes(dataUrl);
  return /^data:image\/jpe?g/i.test(dataUrl) ? doc.embedJpg(bytes) : doc.embedPng(bytes);
}

export const toRgb = (hex) => { const c = hexToRgb01(hex); return rgb(c.r, c.g, c.b); };

/**
 * Convert a point in on-screen page coordinates (pdf.js viewport at scale 1,
 * origin top-left, y down) into PDF user space. Handles page rotation & crop box.
 */
export const toPdf = (viewport, x, y) => {
  const [px, py] = viewport.convertToPdfPoint(x, y);
  return { x: px, y: py };
};

/** Rotate a local offset (screen coords, y down) by a visual counter-clockwise angle. */
export function rotateOffset(dx, dy, angleDeg) {
  const t = (angleDeg * Math.PI) / 180;
  return { dx: dx * Math.cos(t) + dy * Math.sin(t), dy: -dx * Math.sin(t) + dy * Math.cos(t) };
}

export const pdfRotation = (viewport, extra = 0) => degrees((viewport.rotation + extra) % 360);
