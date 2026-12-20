import { useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import DropZone from '../components/DropZone.jsx';
import FileBar from '../components/FileBar.jsx';
import ColorPicker from '../components/ColorPicker.jsx';
import { usePdf } from '../lib/usePdf.js';
import { downloadBlob, baseName, parseRanges, friendlyError, renderPageToCanvas } from '../lib/pdf.js';
import { FONTS, cssFont, measureLines, metrics, getFont, canEncode, textToPng, embedImage, toRgb, toPdf, rotateOffset, pdfRotation } from '../lib/draw.js';
import { toast } from '../lib/toast.js';

/** Deterministic pseudo-random in [0,1) so the preview matches the saved PDF exactly. */
function rand(i, j, k) {
  const x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Centre points (screen coords) for each copy of the watermark on a page.
 * "tiled": copies cover the whole page on a lattice aligned with the text's
 * angle. Each copy sits in its own cell with a clear margin, so copies never
 * overlap; rows are offset by an irrational step and every copy is nudged
 * inside its margin, so nothing lines up in neat rows or columns.
 */
function placements(vw, vh, w, h, angle, layout, spacing = 1) {
  if (layout === 'center') return [{ x: vw / 2, y: vh / 2 }];
  const t = (angle * Math.PI) / 180;
  const bh = Math.abs(w * Math.sin(t)) + Math.abs(h * Math.cos(t));
  if (layout === 'top') return [{ x: vw / 2, y: Math.max(bh / 2 + 18, 30) }];
  if (layout === 'bottom') return [{ x: vw / 2, y: vh - Math.max(bh / 2 + 18, 30) }];

  const gapX = Math.max(w * 0.3, h * 1.2) * spacing; // clear space between copies along the text
  const gapY = h * 1.8 * spacing;                     // clear space between rows
  const stepX = w + gapX, stepY = h + gapY;
  // Unit vectors of the text direction (u) and its perpendicular (v), screen y-down.
  const ux = Math.cos(t), uy = -Math.sin(t), vx = Math.sin(t), vy = Math.cos(t);
  const cx = vw / 2, cy = vh / 2;
  const reach = Math.hypot(vw, vh) / 2 + Math.max(w, h);
  const pad = Math.hypot(w, h) / 2;
  const pts = [];
  const rows = Math.ceil(reach / stepY) + 1;
  for (let r = -rows; r <= rows; r++) {
    const shift = ((r * 0.6180339887) % 1 + 1) % 1 * stepX; // golden-ratio stagger per row
    const cols = Math.ceil(reach / stepX) + 2;
    for (let c = -cols; c <= cols; c++) {
      // Nudge within 40% of the clear margin: keeps copies apart but breaks alignment.
      const a = c * stepX + shift + (rand(r, c, 1) - 0.5) * gapX * 0.8;
      const b = r * stepY + (rand(r, c, 2) - 0.5) * gapY * 0.8;
      const x = cx + a * ux + b * vx;
      const y = cy + a * uy + b * vy;
      if (x > -pad && x < vw + pad && y > -pad && y < vh + pad) pts.push({ x, y });
    }
  }
  return pts;
}

export default function WatermarkTool() {
  const { pdf, loading, load, reset } = usePdf();
  const [kind, setKind] = useState('text');
  const [text, setText] = useState('CONFIDENTIAL');
  const [family, setFamily] = useState('sans');
  const [bold, setBold] = useState(true);
  const [size, setSize] = useState(36);
  const [color, setColor] = useState('#dc2626');
  const [opacity, setOpacity] = useState(0.25);
  const [angle, setAngle] = useState(45);
  const [layout, setLayout] = useState('tiled');
  const [spacing, setSpacing] = useState(1);
  const [scope, setScope] = useState('all');
  const [range, setRange] = useState('');
  const [image, setImage] = useState(null); // { url, iw, ih, el }
  const [imgPct, setImgPct] = useState(40);
  const [previewPage, setPreviewPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const overlayRef = useRef(null);
  const wrapRef = useRef(null);
  const [vp, setVp] = useState(null);

  // Render preview page
  useEffect(() => {
    if (!pdf) return;
    let alive = true;
    (async () => {
      const page = await pdf.doc.getPage(previewPage);
      const base = page.getViewport({ scale: 1 });
      const maxW = Math.min(wrapRef.current?.clientWidth || 500, 560);
      const scale = maxW / base.width;
      if (!alive) return;
      await renderPageToCanvas(page, scale, canvasRef.current);
      if (alive) setVp({ base, scale });
    })().catch(() => {});
    return () => { alive = false; };
  }, [pdf, previewPage]);

  const box = useMemo(() => {
    if (!vp) return null;
    if (kind === 'text') return { w: measureLines([text || ' '], family, bold, size), h: size };
    if (!image) return null;
    const w = (vp.base.width * imgPct) / 100;
    return { w, h: (w * image.ih) / image.iw };
  }, [vp, kind, text, family, bold, size, image, imgPct]);

  // Draw preview overlay
  useEffect(() => {
    const cv = overlayRef.current;
    if (!cv || !vp) return;
    const { base, scale } = vp;
    const ratio = window.devicePixelRatio || 1;
    cv.width = base.width * scale * ratio;
    cv.height = base.height * scale * ratio;
    cv.style.width = `${base.width * scale}px`;
    cv.style.height = `${base.height * scale}px`;
    const c = cv.getContext('2d');
    c.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0);
    c.clearRect(0, 0, base.width, base.height);
    if (!box) return;
    c.globalAlpha = opacity;
    for (const p of placements(base.width, base.height, box.w, box.h, angle, layout, spacing)) {
      c.save();
      c.translate(p.x, p.y);
      c.rotate((-angle * Math.PI) / 180);
      if (kind === 'text') {
        c.font = cssFont(family, bold, size);
        c.fillStyle = color;
        c.fillText(text, -box.w / 2, size * 0.35);
      } else if (image?.el) {
        c.drawImage(image.el, -box.w / 2, -box.h / 2, box.w, box.h);
      }
      c.restore();
    }
  }, [vp, box, opacity, angle, layout, spacing, kind, family, bold, size, color, text, image]);

  if (!pdf) return <DropZone onFiles={([f]) => load(f)} title={loading ? 'Opening…' : 'Drop a PDF to watermark'} />;

  const pickImage = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const el = new Image();
      el.onload = () => setImage({ url: reader.result, iw: el.naturalWidth, ih: el.naturalHeight, el });
      el.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const apply = async () => {
    setBusy(true);
    try {
      if (kind === 'text' && !text.trim()) throw new Error('Type some watermark text first.');
      if (kind === 'image' && !image) throw new Error('Choose a logo or image first.');
      const doc = await PDFDocument.load(pdf.bytes);
      const targets = scope === 'all' ? doc.getPageIndices() : parseRanges(range, pdf.numPages);
      let font, png, vector = true;
      if (kind === 'text') {
        font = await getFont(doc, family, bold);
        vector = canEncode(font, text);
        if (!vector) {
          const r = textToPng([text], { family, bold, size, color }, 4);
          png = { img: await embedImage(doc, r.dataUrl), w: r.w, h: r.h, baseline: metrics(family, bold, size).baseline };
        }
      } else {
        // Normalise any image type (incl. webp/gif) into PNG for embedding.
        const cv = document.createElement('canvas');
        cv.width = image.iw; cv.height = image.ih;
        cv.getContext('2d').drawImage(image.el, 0, 0);
        png = { img: await embedImage(doc, cv.toDataURL('image/png')) };
      }

      for (const i of targets) {
        const page = doc.getPage(i);
        const viewport = (await pdf.doc.getPage(i + 1)).getViewport({ scale: 1 });
        const vw = viewport.width, vh = viewport.height;
        let w, h;
        if (kind === 'text') { w = measureLines([text], family, bold, size); h = size; }
        else { w = (vw * imgPct) / 100; h = (w * image.ih) / image.iw; }
        const rotate = pdfRotation(viewport, angle);
        for (const p of placements(vw, vh, w, h, angle, layout, spacing)) {
          if (kind === 'text' && vector) {
            const o = rotateOffset(-w / 2, size * 0.35, angle);
            const a = toPdf(viewport, p.x + o.dx, p.y + o.dy);
            page.drawText(text, { x: a.x, y: a.y, size, font, color: toRgb(color), opacity, rotate });
          } else if (kind === 'text') {
            const o = rotateOffset(-w / 2, size * 0.35 - png.baseline + png.h, angle);
            const a = toPdf(viewport, p.x + o.dx, p.y + o.dy);
            page.drawImage(png.img, { x: a.x, y: a.y, width: png.w, height: png.h, opacity, rotate });
          } else {
            const o = rotateOffset(-w / 2, h / 2, angle);
            const a = toPdf(viewport, p.x + o.dx, p.y + o.dy);
            page.drawImage(png.img, { x: a.x, y: a.y, width: w, height: h, opacity, rotate });
          }
        }
      }
      downloadBlob(await doc.save(), `${baseName(pdf.name)}_watermarked.pdf`);
      toast('Watermarked PDF downloaded', 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <FileBar pdf={pdf} onClose={reset} />
      <div className="wm-layout">
        <div className="panel wm-controls">
          <div className="segmented small">
            <button className={kind === 'text' ? 'on' : ''} onClick={() => setKind('text')}>Text</button>
            <button className={kind === 'image' ? 'on' : ''} onClick={() => setKind('image')}>Image / logo</button>
          </div>

          {kind === 'text' ? (
            <>
              <label className="field"><span>Text</span><input value={text} onChange={(e) => setText(e.target.value)} /></label>
              <div className="row gap wrap">
                <label className="field inline"><span>Font</span>
                  <select value={family} onChange={(e) => setFamily(e.target.value)}>
                    {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
                  </select>
                </label>
                <label className="check-field"><input type="checkbox" checked={bold} onChange={(e) => setBold(e.target.checked)} /> Bold</label>
              </div>
              <label className="field"><span>Size · {size}pt</span><input type="range" min="10" max="160" value={size} onChange={(e) => setSize(+e.target.value)} /></label>
              <div className="field"><span>Colour</span><ColorPicker value={color} onChange={setColor} /></div>
            </>
          ) : (
            <>
              <label className="btn ghost file-btn">
                {image ? 'Change image' : 'Choose image (PNG, JPG)'}
                <input type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files[0])} />
              </label>
              <label className="field"><span>Width · {imgPct}% of page</span><input type="range" min="5" max="100" value={imgPct} onChange={(e) => setImgPct(+e.target.value)} /></label>
            </>
          )}

          <label className="field"><span>Opacity · {Math.round(opacity * 100)}%</span><input type="range" min="0.05" max="1" step="0.05" value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
          <label className="field"><span>Angle · {angle}°</span><input type="range" min="-90" max="90" step="5" value={angle} onChange={(e) => setAngle(+e.target.value)} /></label>
          <div className="field"><span>Position</span>
            <div className="segmented small">
              {['center', 'tiled', 'top', 'bottom'].map((l) => (
                <button key={l} className={layout === l ? 'on' : ''} onClick={() => setLayout(l)}>{l[0].toUpperCase() + l.slice(1)}</button>
              ))}
            </div>
          </div>
          {layout === 'tiled' && (
            <label className="field"><span>Spacing · {spacing < 0.8 ? 'Dense' : spacing > 1.6 ? 'Sparse' : 'Normal'}</span>
              <input type="range" min="0.4" max="2.5" step="0.1" value={spacing} onChange={(e) => setSpacing(+e.target.value)} />
            </label>
          )}
          <div className="field"><span>Pages</span>
            <div className="segmented small">
              <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>All pages</button>
              <button className={scope === 'some' ? 'on' : ''} onClick={() => setScope('some')}>Choose pages</button>
            </div>
            {scope === 'some' && <input value={range} onChange={(e) => setRange(e.target.value)} placeholder="e.g. 1-3, 5" />}
          </div>
          <button className="btn primary block" disabled={busy} onClick={apply}>{busy ? 'Applying…' : 'Apply & download'}</button>
        </div>

        <div className="wm-preview" ref={wrapRef}>
          <div className="preview-stack">
            <canvas ref={canvasRef} />
            <canvas ref={overlayRef} className="overlay-canvas" />
          </div>
          {pdf.numPages > 1 && (
            <div className="row gap center">
              <button className="icon-btn" disabled={previewPage <= 1} onClick={() => setPreviewPage((p) => p - 1)}>‹</button>
              <span className="muted">Preview page {previewPage} / {pdf.numPages}</span>
              <button className="icon-btn" disabled={previewPage >= pdf.numPages} onClick={() => setPreviewPage((p) => p + 1)}>›</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
