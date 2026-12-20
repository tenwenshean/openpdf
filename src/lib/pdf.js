import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjsLib };

/** Read a File into an ArrayBuffer (stays in memory only). */
export const readFile = (file) => file.arrayBuffer();

/** pdf.js mutates/transfers the buffer it is given, so always pass a copy. */
export async function openPdfJs(bytes) {
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(bytes).slice(),
    isEvalSupported: false,
    disableAutoFetch: true,
  });
  return task.promise;
}

export async function renderPageToCanvas(page, scale, canvas) {
  const viewport = page.getViewport({ scale });
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return viewport;
}

/** Small thumbnail as a data URL. */
export async function thumbnail(page, width = 160, rotation = 0) {
  const base = page.getViewport({ scale: 1, rotation: (page.rotate + rotation) % 360 });
  const scale = width / base.width;
  const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const url = canvas.toDataURL('image/jpeg', 0.8);
  canvas.width = canvas.height = 0;
  return url;
}

export function downloadBlob(data, filename, type = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function hexToRgb01(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

/** Parse "1-3, 5, 8-" into sorted unique 0-based indexes. */
export function parseRanges(input, total) {
  const out = new Set();
  const parts = String(input).split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one page or range.');
  for (const part of parts) {
    const m = part.match(/^(\d*)\s*-\s*(\d*)$/);
    if (m) {
      const a = m[1] ? parseInt(m[1], 10) : 1;
      const b = m[2] ? parseInt(m[2], 10) : total;
      if (a < 1 || b > total || a > b) throw new Error(`Range "${part}" is outside 1–${total}.`);
      for (let i = a; i <= b; i++) out.add(i - 1);
    } else if (/^\d+$/.test(part)) {
      const n = parseInt(part, 10);
      if (n < 1 || n > total) throw new Error(`Page ${n} is outside 1–${total}.`);
      out.add(n - 1);
    } else {
      throw new Error(`Couldn't read "${part}". Use numbers like 1-3, 5.`);
    }
  }
  return [...out].sort((x, y) => x - y);
}

export const baseName = (name) => name.replace(/\.pdf$/i, '');

export function friendlyError(err) {
  const msg = String(err?.message || err);
  if (/encrypt/i.test(msg) || err?.name === 'PasswordException')
    return 'This PDF is password-protected. Please remove the password first, then try again.';
  if (/Invalid PDF|No PDF header|Failed to parse/i.test(msg))
    return "This file doesn't look like a valid PDF.";
  return msg;
}

export const formatSize = (b) =>
  b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;
