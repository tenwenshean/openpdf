import { useCallback, useEffect, useRef, useState } from 'react';
import ColorPicker from './ColorPicker.jsx';

const SIG_COLORS = ['#111827', '#1d4ed8', '#0b2a6f', '#dc2626', '#059669', '#7c3aed'];
const TYPE_FONTS = [
  { id: 'script', label: 'Script', css: '"Dancing Script", cursive', weight: 600 },
  { id: 'italic', label: 'Italic', css: 'Georgia, "Times New Roman", serif', weight: 400, style: 'italic' },
  { id: 'plain', label: 'Plain', css: 'Helvetica, Arial, sans-serif', weight: 400 },
];

/** Crop a canvas to its non-transparent pixels and return a PNG data URL. */
function trimCanvas(canvas, pad = 6) {
  const c = canvas.getContext('2d');
  const { width, height } = canvas;
  const data = c.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { dataUrl: out.toDataURL('image/png'), w: out.width, h: out.height };
}

function drawStrokes(ctx, strokes, color, width, scale) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width * scale;
  for (const s of strokes) {
    if (s.length === 1) {
      ctx.beginPath();
      ctx.arc(s[0].x * scale, s[0].y * scale, (width * scale) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(s[0].x * scale, s[0].y * scale);
    for (let i = 1; i < s.length - 1; i++) {
      const mx = (s[i].x + s[i + 1].x) / 2, my = (s[i].y + s[i + 1].y) / 2;
      ctx.quadraticCurveTo(s[i].x * scale, s[i].y * scale, mx * scale, my * scale);
    }
    const last = s[s.length - 1];
    ctx.lineTo(last.x * scale, last.y * scale);
    ctx.stroke();
  }
}

export default function SignatureModal({ onClose, onDone, recent = [] }) {
  const [tab, setTab] = useState('draw');
  const [color, setColor] = useState('#1d4ed8');
  const [width, setWidth] = useState(3);
  const [strokes, setStrokes] = useState([]);
  const [typed, setTyped] = useState('');
  const [typeFont, setTypeFont] = useState('script');
  const [upload, setUpload] = useState(null);
  const [removeBg, setRemoveBg] = useState(true);
  const canvasRef = useRef(null);
  const boxRef = useRef(null);
  const current = useRef(null);
  const [size, setSize] = useState({ w: 500, h: 200 });

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: 200 }));
    if (boxRef.current) ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [tab]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const redraw = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const r = window.devicePixelRatio || 1;
    cv.width = size.w * r; cv.height = size.h * r;
    cv.style.width = `${size.w}px`; cv.style.height = `${size.h}px`;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (tab === 'draw') {
      drawStrokes(ctx, current.current ? [...strokes, current.current] : strokes, color, width, r);
    } else if (tab === 'type' && typed) {
      const f = TYPE_FONTS.find((x) => x.id === typeFont);
      let fs = 64;
      ctx.font = `${f.style || ''} ${f.weight} ${fs * r}px ${f.css}`;
      while (ctx.measureText(typed).width > (size.w - 30) * r && fs > 16) {
        fs -= 2;
        ctx.font = `${f.style || ''} ${f.weight} ${fs * r}px ${f.css}`;
      }
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.fillText(typed, 15 * r, (size.h / 2) * r);
    }
  }, [size, strokes, color, width, tab, typed, typeFont]);

  useEffect(() => { redraw(); }, [redraw]);
  useEffect(() => {
    document.fonts?.load('600 40px "Dancing Script"').then(redraw).catch(() => {});
  }, [redraw]);

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    current.current = [pos(e)];
    redraw();
  };
  const moveP = (e) => {
    if (!current.current) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) current.current.push(pos(ev));
    redraw();
  };
  const up = () => {
    if (!current.current) return;
    const s = current.current;
    current.current = null;
    setStrokes((x) => [...x, s]);
  };

  const pickUpload = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setUpload(img);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const finish = async () => {
    let result = null;
    if (tab === 'upload') {
      if (!upload) return;
      const cv = document.createElement('canvas');
      const max = 1200;
      const k = Math.min(1, max / Math.max(upload.naturalWidth, upload.naturalHeight));
      cv.width = Math.round(upload.naturalWidth * k); cv.height = Math.round(upload.naturalHeight * k);
      const ctx = cv.getContext('2d');
      ctx.drawImage(upload, 0, 0, cv.width, cv.height);
      if (removeBg) {
        const im = ctx.getImageData(0, 0, cv.width, cv.height);
        const d = im.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          if (lum > 200) d[i + 3] = 0;
          else if (lum > 150) d[i + 3] = Math.round(d[i + 3] * (200 - lum) / 50);
        }
        ctx.putImageData(im, 0, 0);
      }
      result = trimCanvas(cv);
    } else {
      // Re-render at high resolution for a crisp result in the PDF.
      const scale = 4;
      const cv = document.createElement('canvas');
      cv.width = size.w * scale; cv.height = size.h * scale;
      const ctx = cv.getContext('2d');
      if (tab === 'draw') {
        if (!strokes.length) return;
        drawStrokes(ctx, strokes, color, width, scale);
      } else {
        if (!typed.trim()) return;
        const f = TYPE_FONTS.find((x) => x.id === typeFont);
        await document.fonts?.load(`${f.weight} 40px ${f.css}`).catch(() => {});
        let fs = 64;
        const setF = () => (ctx.font = `${f.style || ''} ${f.weight} ${fs * scale}px ${f.css}`);
        setF();
        while (ctx.measureText(typed).width > (size.w - 30) * scale && fs > 16) { fs -= 2; setF(); }
        ctx.fillStyle = color;
        ctx.textBaseline = 'middle';
        ctx.fillText(typed, 15 * scale, (size.h / 2) * scale);
      }
      result = trimCanvas(cv, 8);
    }
    if (result) onDone(result);
  };

  const canFinish = tab === 'draw' ? strokes.length > 0 : tab === 'type' ? typed.trim() : !!upload;

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Create signature">
        <div className="modal-head">
          <h2>Add your signature</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>

        {recent.length > 0 && (
          <div className="recent-sigs">
            <span className="muted small">Use again:</span>
            {recent.map((s, i) => (
              <button key={i} className="recent-sig" onClick={() => onDone(s)}><img src={s.dataUrl} alt="Saved signature" /></button>
            ))}
          </div>
        )}

        <div className="segmented small">
          {['draw', 'type', 'upload'].map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>

        {tab !== 'upload' && (
          <div className="sig-pad" ref={boxRef}>
            {tab === 'type' && (
              <input className="sig-type-input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type your name" autoFocus />
            )}
            <canvas
              ref={canvasRef}
              className={tab === 'draw' ? 'drawable' : ''}
              onPointerDown={tab === 'draw' ? down : undefined}
              onPointerMove={tab === 'draw' ? moveP : undefined}
              onPointerUp={tab === 'draw' ? up : undefined}
              onPointerCancel={tab === 'draw' ? up : undefined}
            />
            {tab === 'draw' && !strokes.length && <div className="sig-hint">Sign here with your mouse, finger or stylus</div>}
            <div className="sig-line" />
          </div>
        )}

        {tab === 'upload' && (
          <div className="stack">
            <label className="btn ghost file-btn">
              {upload ? 'Choose a different image' : 'Choose a photo or scan of your signature'}
              <input type="file" accept="image/*" hidden onChange={(e) => pickUpload(e.target.files[0])} />
            </label>
            {upload && <img className="upload-preview" src={upload.src} alt="Uploaded signature" />}
            <label className="check-field"><input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} /> Remove white background</label>
          </div>
        )}

        {tab !== 'upload' && (
          <div className="sig-options">
            <div className="field"><span>Ink colour</span><ColorPicker value={color} onChange={setColor} swatches={SIG_COLORS} /></div>
            {tab === 'draw' && (
              <label className="field"><span>Pen thickness</span><input type="range" min="1" max="8" step="0.5" value={width} onChange={(e) => setWidth(+e.target.value)} /></label>
            )}
            {tab === 'type' && (
              <div className="field"><span>Style</span>
                <div className="segmented small">
                  {TYPE_FONTS.map((f) => (
                    <button key={f.id} className={typeFont === f.id ? 'on' : ''} style={{ fontFamily: f.css, fontStyle: f.style }} onClick={() => setTypeFont(f.id)}>{f.label}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="modal-foot">
          {tab === 'draw' && (
            <>
              <button className="btn ghost" onClick={() => setStrokes((s) => s.slice(0, -1))} disabled={!strokes.length}>Undo stroke</button>
              <button className="btn ghost" onClick={() => setStrokes([])} disabled={!strokes.length}>Clear</button>
            </>
          )}
          <span className="spacer" />
          <button className="btn primary" disabled={!canFinish} onClick={finish}>Use signature</button>
        </div>
      </div>
    </div>
  );
}
