import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { flushSync } from 'react-dom';
import DropZone from '../components/DropZone.jsx';
import FileBar from '../components/FileBar.jsx';
import ColorPicker from '../components/ColorPicker.jsx';
import SignatureModal from '../components/SignatureModal.jsx';
import { usePdf } from '../lib/usePdf.js';
import { downloadBlob, baseName, friendlyError } from '../lib/pdf.js';
import {
  FONTS, LINE_HEIGHT, cssFont, metrics, measureLines, getFont, canEncode, textToPng,
  embedImage, toRgb, toPdf, pdfRotation, dataUrlToBytes,
} from '../lib/draw.js';
import { toast } from '../lib/toast.js';

let uid = 1;
const MODES = {
  select: { label: 'Select', icon: 'M5 3l14 8-6 2-2 6z' },
  text: { label: 'Text', icon: 'M5 6V4h14v2M12 4v16M9 20h6' },
  sign: { label: 'Sign', icon: 'M3 17c3-1 4-9 7-9s-1 9 2 9 3-4 5-4 2 3 4 3M3 21h18' },
  image: { label: 'Image', icon: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01' },
  whiteout: { label: 'White-out', icon: 'M4 7h16v10H4zM8 11h8' },
};

function Icon({ d, size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- One page: canvas + annotation overlay ---------- */
function PageView({ doc, index, viewport, zoom, mode, onPagePointerDown, onPageClick, children }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const taskRef = useRef(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '600px' });
    io.observe(wrapRef.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const page = await doc.getPage(index + 1);
        if (!alive) return;
        const vp = page.getViewport({ scale: zoom });
        const r = Math.min(window.devicePixelRatio || 1, 2.5);
        const cv = canvasRef.current;
        taskRef.current?.cancel();
        const off = document.createElement('canvas');
        off.width = Math.floor(vp.width * r);
        off.height = Math.floor(vp.height * r);
        const ctx = off.getContext('2d');
        ctx.setTransform(r, 0, 0, r, 0, 0);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, vp.width, vp.height);
        const task = page.render({ canvasContext: ctx, viewport: vp });
        taskRef.current = task;
        await task.promise;
        if (!alive) return;
        cv.width = off.width;
        cv.height = off.height;
        cv.getContext('2d').drawImage(off, 0, 0);
      } catch { /* cancelled */ }
    }, 60);
    return () => { alive = false; clearTimeout(t); taskRef.current?.cancel(); };
  }, [visible, doc, index, zoom]);

  const w = viewport.width * zoom;
  const h = viewport.height * zoom;
  return (
    <div className="page-wrap">
      <div className="page" ref={wrapRef} style={{ width: w, height: h }} data-page={index}>
        <canvas ref={canvasRef} style={{ width: w, height: h }} />
        <div
          className={`overlay mode-${mode}`}
          onPointerDown={(e) => onPagePointerDown(e, index)}
          onClick={(e) => onPageClick(e, index)}
        >
          {children}
        </div>
      </div>
      <div className="page-label">Page {index + 1}</div>
    </div>
  );
}

/* ---------- Editable text box ---------- */
function TextBox({ a, zoom, selected, onChange, onFocus, onBlurEmpty, autoFocus }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (ref.current && ref.current.innerText !== a.text) ref.current.innerText = a.text;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (autoFocus && ref.current) {
      ref.current.focus();
      const range = document.createRange();
      range.selectNodeContents(ref.current);
      range.collapse(false);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(range);
    }
  }, [autoFocus]);
  return (
    <div
      ref={ref}
      className="text-edit"
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      data-placeholder="Type here"
      style={{
        font: cssFont(a.family, a.bold, a.size * zoom),
        lineHeight: LINE_HEIGHT,
        color: a.color,
      }}
      onPointerDown={(e) => { e.stopPropagation(); onFocus(); }}
      onFocus={onFocus}
      onInput={(e) => onChange(e.currentTarget.innerText.replace(/\n$/, ''))}
      onBlur={(e) => { if (!e.currentTarget.innerText.trim()) onBlurEmpty(); }}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
      aria-label="Text box"
      tabIndex={selected ? 0 : -1}
    />
  );
}

export default function EditTool() {
  const { pdf, loading, load, reset } = usePdf();
  const [viewports, setViewports] = useState([]);
  const [annots, setAnnots] = useState([]);
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [focusId, setFocusId] = useState(null);
  const [mode, setMode] = useState('select');
  const [pending, setPending] = useState(null); // image waiting to be placed
  const [showSig, setShowSig] = useState(false);
  const [recentSigs, setRecentSigs] = useState([]);
  const [textStyle, setTextStyle] = useState({ family: 'sans', bold: false, size: 14, color: '#111827' });
  const [fitScale, setFitScale] = useState(1);
  const [userZoom, setUserZoom] = useState(1);
  const [flatten, setFlatten] = useState(false);
  const [stripMeta, setStripMeta] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drawRect, setDrawRect] = useState(null);
  const scrollRef = useRef(null);
  const imageInput = useRef(null);
  const annotsRef = useRef(annots);
  annotsRef.current = annots;

  const zoom = fitScale * userZoom;

  /* Load page sizes */
  useEffect(() => {
    if (!pdf) { setViewports([]); setAnnots([]); setHistory([]); return; }
    (async () => {
      const vps = [];
      for (let i = 1; i <= pdf.numPages; i++) vps.push((await pdf.doc.getPage(i)).getViewport({ scale: 1 }));
      setViewports(vps);
    })();
  }, [pdf]);

  /* Fit pages to the available width */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !viewports.length) return;
    const maxW = Math.max(...viewports.map((v) => v.width));
    const ro = new ResizeObserver(([e]) => {
      const avail = e.contentRect.width - (window.innerWidth < 640 ? 16 : 48);
      setFitScale(Math.max(0.25, Math.min(1.6, avail / maxW)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewports]);

  /* History helpers */
  const commit = useCallback((next) => {
    setHistory((h) => [...h.slice(-49), annotsRef.current]);
    setAnnots(next);
  }, []);
  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      setAnnots(h[h.length - 1]);
      setSelectedId(null);
      return h.slice(0, -1);
    });
  }, []);
  const update = (id, patch, record = false) => {
    const next = annotsRef.current.map((a) => (a.id === id ? { ...a, ...patch } : a));
    record ? commit(next) : setAnnots(next);
  };
  const remove = useCallback((id) => {
    commit(annotsRef.current.filter((a) => a.id !== id));
    setSelectedId(null);
  }, [commit]);

  /* Keyboard shortcuts */
  useEffect(() => {
    const onKey = (e) => {
      const editing = document.activeElement?.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editing) { e.preventDefault(); undo(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !editing) { e.preventDefault(); remove(selectedId); }
      if (e.key === 'Escape') { setSelectedId(null); setMode('select'); setPending(null); document.activeElement?.blur?.(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, remove, selectedId]);

  /* Convert pointer to page coordinates (scale 1) */
  const pagePoint = (e, pageEl) => {
    const r = pageEl.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };

  const onPagePointerDown = (e, page) => {
    if (e.target !== e.currentTarget) return;
    const vp = viewports[page];
    const p = pagePoint(e, e.currentTarget);
    if (mode === 'text' || mode === 'place') {
      return; // handled on click so mobile keyboards open reliably
    } else if (mode === 'whiteout') {
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const start = p;
      setDrawRect({ page, x: p.x, y: p.y, w: 0, h: 0 });
      const move = (ev) => {
        const q = pagePoint(ev, el);
        const x = Math.max(0, Math.min(start.x, q.x)), y = Math.max(0, Math.min(start.y, q.y));
        setDrawRect({ page, x, y, w: Math.min(vp.width, Math.max(start.x, q.x)) - x, h: Math.min(vp.height, Math.max(start.y, q.y)) - y });
      };
      const up = (ev) => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        const q = pagePoint(ev, el);
        let x = Math.min(start.x, q.x), y = Math.min(start.y, q.y);
        let w = Math.abs(q.x - start.x), h = Math.abs(q.y - start.y);
        if (w < 6 || h < 4) { w = 120; h = 24; x = start.x - 60; y = start.y - 12; }
        x = Math.max(0, x); y = Math.max(0, y);
        w = Math.min(w, vp.width - x); h = Math.min(h, vp.height - y);
        const a = { id: uid++, page, type: 'whiteout', x, y, w, h, color: '#ffffff' };
        commit([...annotsRef.current, a]);
        setSelectedId(a.id);
        setDrawRect(null);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    } else {
      setSelectedId(null);
      document.activeElement?.blur?.();
    }
  };

  const onPageClick = (e, page) => {
    if (e.target !== e.currentTarget) return;
    const vp = viewports[page];
    const p = pagePoint(e, e.currentTarget);
    if (mode === 'text') {
      const a = { id: uid++, page, type: 'text', x: p.x, y: Math.max(0, p.y - textStyle.size * 0.6), text: '', ...textStyle };
      flushSync(() => {
        commit([...annotsRef.current, a]);
        setSelectedId(a.id);
        setFocusId(a.id);
        setMode('select');
      });
      document.querySelector(`[data-annot="${a.id}"] .text-edit`)?.focus();
    } else if (mode === 'place' && pending) {
      const w = Math.min(pending.w, vp.width * 0.9);
      const h = (w * pending.h) / pending.w;
      const a = {
        id: uid++, page, type: 'image', src: pending.dataUrl, ratio: pending.w / pending.h, w, h,
        x: Math.min(Math.max(0, p.x - w / 2), vp.width - w), y: Math.min(Math.max(0, p.y - h / 2), vp.height - h),
      };
      commit([...annotsRef.current, a]);
      setSelectedId(a.id);
      setPending(null);
      setMode('select');
    }
  };

  /* Drag to move / resize */
  const beginDrag = (e, a, kind) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(a.id);
    const vp = viewports[a.page];
    const sx = e.clientX, sy = e.clientY;
    const orig = { ...a };
    const textW = a.type === 'text' ? measureLines((a.text || ' ').split('\n'), a.family, a.bold, a.size) : 0;
    let moved = false;
    const before = annotsRef.current;
    const move = (ev) => {
      const dx = (ev.clientX - sx) / zoom, dy = (ev.clientY - sy) / zoom;
      if (Math.abs(dx) + Math.abs(dy) > 0.5) moved = true;
      if (kind === 'move') {
        const w = a.type === 'text' ? textW : orig.w;
        const h = a.type === 'text' ? a.size * LINE_HEIGHT : orig.h;
        update(a.id, {
          x: Math.min(Math.max(-w * 0.5, orig.x + dx), vp.width - w * 0.5),
          y: Math.min(Math.max(0, orig.y + dy), vp.height - h * 0.5),
        });
      } else if (a.type === 'image') {
        const w = Math.max(16, Math.min(orig.w + dx, vp.width - orig.x));
        update(a.id, { w, h: w / orig.ratio });
      } else if (a.type === 'whiteout') {
        update(a.id, { w: Math.max(6, Math.min(orig.w + dx, vp.width - orig.x)), h: Math.max(4, Math.min(orig.h + dy, vp.height - orig.y)) });
      } else if (a.type === 'text') {
        update(a.id, { size: Math.max(6, Math.min(144, Math.round(orig.size + dy * 0.6))) });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (moved) setHistory((h) => [...h.slice(-49), before]);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  /* Tool buttons */
  const chooseMode = (m) => {
    setSelectedId(null);
    if (m === 'sign') { setShowSig(true); return; }
    if (m === 'image') { imageInput.current?.click(); return; }
    setPending(null);
    setMode(m);
  };

  const onSignature = (sig) => {
    setShowSig(false);
    setRecentSigs((r) => [sig, ...r.filter((x) => x.dataUrl !== sig.dataUrl)].slice(0, 4));
    // Default placed width ~ 170pt
    const w = 170, h = (170 * sig.h) / sig.w;
    setPending({ dataUrl: sig.dataUrl, w, h });
    setMode('place');
    toast('Tap or click on the page where the signature should go');
  };

  const onImageFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // Normalise to PNG (supports webp/gif/etc.) and cap size.
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        const isJpg = /jpe?g/i.test(file.type);
        const dataUrl = isJpg ? cv.toDataURL('image/jpeg', 0.92) : cv.toDataURL('image/png');
        const w = 200, h = (200 * cv.height) / cv.width;
        setPending({ dataUrl, w, h });
        setMode('place');
        toast('Tap or click on the page to place the image');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  /* ---------- Export ---------- */
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  const save = async () => {
    setBusy(true);
    document.activeElement?.blur?.();
    try {
      const list = annotsRef.current.filter((a) => a.type !== 'text' || a.text.trim());
      const doc = await PDFDocument.load(pdf.bytes);
      const byPage = new Map();
      list.forEach((a) => byPage.set(a.page, [...(byPage.get(a.page) || []), a]));
      const imgCache = new Map();
      const getImg = async (src) => {
        if (!imgCache.has(src)) imgCache.set(src, await embedImage(doc, src));
        return imgCache.get(src);
      };

      for (const [pi, items] of byPage) {
        const vp = viewports[pi];
        const rasterize = flatten && items.some((a) => a.type === 'whiteout');

        if (rasterize) {
          // Burn everything into a picture of the page so covered content is truly gone.
          const scale = 2.5;
          const pj = await pdf.doc.getPage(pi + 1);
          const v2 = pj.getViewport({ scale });
          const cv = document.createElement('canvas');
          cv.width = Math.ceil(v2.width); cv.height = Math.ceil(v2.height);
          const ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
          await pj.render({ canvasContext: ctx, viewport: v2 }).promise;
          ctx.scale(scale, scale);
          for (const a of items) {
            if (a.type === 'whiteout') { ctx.fillStyle = a.color; ctx.fillRect(a.x, a.y, a.w, a.h); }
            else if (a.type === 'image') ctx.drawImage(await loadImg(a.src), a.x, a.y, a.w, a.h);
            else {
              const { lh, baseline } = metrics(a.family, a.bold, a.size);
              ctx.font = cssFont(a.family, a.bold, a.size);
              ctx.fillStyle = a.color;
              a.text.split('\n').forEach((l, i) => ctx.fillText(l, a.x, a.y + i * lh + baseline));
            }
          }
          const jpg = await doc.embedJpg(dataUrlToBytes(cv.toDataURL('image/jpeg', 0.9)));
          const np = doc.insertPage(pi, [vp.width, vp.height]);
          np.drawImage(jpg, { x: 0, y: 0, width: vp.width, height: vp.height });
          doc.removePage(pi + 1);
          cv.width = cv.height = 0;
          continue;
        }

        const page = doc.getPage(pi);
        const rotate = pdfRotation(vp);
        for (const a of items) {
          if (a.type === 'whiteout' || a.type === 'image') {
            const bl = toPdf(vp, a.x, a.y + a.h);
            if (a.type === 'whiteout') {
              const tr = toPdf(vp, a.x + a.w, a.y);
              page.drawRectangle({
                x: Math.min(bl.x, tr.x), y: Math.min(bl.y, tr.y),
                width: Math.abs(tr.x - bl.x), height: Math.abs(tr.y - bl.y),
                color: toRgb(a.color), borderWidth: 0,
              });
            } else {
              page.drawImage(await getImg(a.src), { x: bl.x, y: bl.y, width: a.w, height: a.h, rotate });
            }
          } else {
            const font = await getFont(doc, a.family, a.bold);
            const lines = a.text.split('\n');
            const { lh, baseline } = metrics(a.family, a.bold, a.size);
            if (lines.every((l) => canEncode(font, l))) {
              lines.forEach((l, i) => {
                if (!l) return;
                const p = toPdf(vp, a.x, a.y + i * lh + baseline);
                page.drawText(l, { x: p.x, y: p.y, size: a.size, font, color: toRgb(a.color), rotate });
              });
            } else {
              // Non-Latin text (e.g. 中文): embed as a crisp image so it always renders.
              const r = textToPng(lines, a, 4);
              const p = toPdf(vp, a.x, a.y + r.h);
              page.drawImage(await getImg(r.dataUrl), { x: p.x, y: p.y, width: r.w, height: r.h, rotate });
            }
          }
        }
      }

      if (stripMeta) {
        doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]);
        doc.setCreator(''); doc.setProducer('');
      }
      downloadBlob(await doc.save(), `${baseName(pdf.name)}_edited.pdf`);
      toast('Your edited PDF has been downloaded', 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!pdf) return <DropZone onFiles={([f]) => load(f)} title={loading ? 'Opening…' : 'Drop a PDF to edit or sign'} />;

  const selected = annots.find((a) => a.id === selectedId);
  const styleTarget = selected?.type === 'text' ? selected : null;
  const setStyle = (patch) => {
    if (styleTarget) update(styleTarget.id, patch, true);
    setTextStyle((s) => ({ ...s, ...patch }));
  };
  const showTextBar = styleTarget || mode === 'text';
  const hasWhiteout = annots.some((a) => a.type === 'whiteout');

  return (
    <div className="editor">
      <FileBar pdf={pdf} onClose={reset} />

      <div className="editor-toolbar" role="toolbar" aria-label="Editing tools">
        <div className="tool-group">
          {Object.entries(MODES).map(([k, m]) => (
            <button
              key={k}
              className={`tool-btn ${mode === k || (k === 'sign' && mode === 'place' && pending) ? 'active' : ''}`}
              onClick={() => chooseMode(k)}
              title={m.label}
            >
              <Icon d={m.icon} />
              <span>{m.label}</span>
            </button>
          ))}
        </div>
        <div className="tool-group">
          <button className="tool-btn" onClick={undo} disabled={!history.length} title="Undo (Ctrl+Z)">
            <Icon d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
            <span>Undo</span>
          </button>
          <button className="tool-btn mobile-only save-tool" onClick={save} disabled={busy} title="Download PDF">
            <Icon d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
            <span>{busy ? 'Saving' : 'Save'}</span>
          </button>
          <div className="zoom">
            <button className="icon-btn" onClick={() => setUserZoom((z) => Math.max(0.4, +(z - 0.15).toFixed(2)))} aria-label="Zoom out">−</button>
            <button className="zoom-val" onClick={() => setUserZoom(1)} title="Fit to width">{Math.round(zoom * 100)}%</button>
            <button className="icon-btn" onClick={() => setUserZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)))} aria-label="Zoom in">+</button>
          </div>
        </div>
      </div>

      {showTextBar && (
        <div className="propbar">
          <select value={(styleTarget || textStyle).family} onChange={(e) => setStyle({ family: e.target.value })} aria-label="Font">
            {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
          </select>
          <div className="stepper">
            <button className="icon-btn" onClick={() => setStyle({ size: Math.max(6, (styleTarget || textStyle).size - 1) })} aria-label="Smaller">A−</button>
            <span>{(styleTarget || textStyle).size}pt</span>
            <button className="icon-btn" onClick={() => setStyle({ size: Math.min(144, (styleTarget || textStyle).size + 1) })} aria-label="Bigger">A+</button>
          </div>
          <button className={`icon-btn bold ${(styleTarget || textStyle).bold ? 'on' : ''}`} onClick={() => setStyle({ bold: !(styleTarget || textStyle).bold })} aria-label="Bold">B</button>
          <ColorPicker value={(styleTarget || textStyle).color} onChange={(c) => setStyle({ color: c })} />
          {styleTarget && <button className="btn ghost small danger" onClick={() => remove(styleTarget.id)}>Delete</button>}
        </div>
      )}

      {mode !== 'select' && (
        <div className="mode-hint">
          {mode === 'text' && 'Tap anywhere on a page to add text.'}
          {mode === 'whiteout' && 'Drag over an area to cover it with white (tap for a small box).'}
          {mode === 'place' && (
            <>
              <img src={pending?.dataUrl} alt="" className="pending-thumb" />
              Tap where you want to place it.
            </>
          )}
          <button className="link-btn" onClick={() => { setMode('select'); setPending(null); }}>Cancel</button>
        </div>
      )}

      <div className="pages-scroll" ref={scrollRef}>
        {viewports.map((vp, i) => (
          <PageView
            key={i}
            doc={pdf.doc}
            index={i}
            viewport={vp}
            zoom={zoom}
            mode={mode}
            onPagePointerDown={onPagePointerDown}
            onPageClick={onPageClick}
          >
            {annots.filter((a) => a.page === i).map((a) => {
              const sel = a.id === selectedId;
              const style = { left: a.x * zoom, top: a.y * zoom };
              if (a.type !== 'text') Object.assign(style, { width: a.w * zoom, height: a.h * zoom });
              return (
                <div
                  key={a.id}
                  data-annot={a.id}
                  className={`annot annot-${a.type} ${sel ? 'selected' : ''}`}
                  style={style}
                  onPointerDown={a.type !== 'text' ? (e) => beginDrag(e, a, 'move') : (e) => { e.stopPropagation(); setSelectedId(a.id); }}
                >
                  {a.type === 'image' && <img src={a.src} alt="" draggable={false} />}
                  {a.type === 'whiteout' && <div className="whiteout-fill" style={{ background: a.color }} />}
                  {a.type === 'text' && (
                    <>
                      <TextBox
                        a={a}
                        zoom={zoom}
                        selected={sel}
                        autoFocus={focusId === a.id}
                        onFocus={() => setSelectedId(a.id)}
                        onChange={(text) => update(a.id, { text })}
                        onBlurEmpty={() => setAnnots((s) => s.filter((x) => x.id !== a.id))}
                      />
                      <button className="handle move-handle" onPointerDown={(e) => beginDrag(e, a, 'move')} aria-label="Move text" title="Drag to move">
                        <Icon d="M12 3v18M3 12h18M12 3l-3 3m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3" size={14} />
                      </button>
                    </>
                  )}
                  {sel && (
                    <>
                      <button className="handle delete-handle" onPointerDown={(e) => { e.stopPropagation(); remove(a.id); }} aria-label="Delete">✕</button>
                      <span className="handle resize-handle" onPointerDown={(e) => beginDrag(e, a, 'resize')} title={a.type === 'text' ? 'Drag to change size' : 'Drag to resize'} />
                    </>
                  )}
                </div>
              );
            })}
            {drawRect?.page === i && (
              <div className="annot annot-whiteout drawing" style={{ left: drawRect.x * zoom, top: drawRect.y * zoom, width: drawRect.w * zoom, height: drawRect.h * zoom }} />
            )}
          </PageView>
        ))}
      </div>

      <div className="save-bar">
        <div className="save-options">
          <label className="check-field" title="Removes title, author and other hidden document info">
            <input type="checkbox" checked={stripMeta} onChange={(e) => setStripMeta(e.target.checked)} /> Remove hidden metadata
          </label>
          {hasWhiteout && (
            <label className="check-field" title="White-out only hides content visually. This option turns those pages into images so the covered text is permanently removed.">
              <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /> Permanently erase what’s under white-out
            </label>
          )}
        </div>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Download PDF'}</button>
      </div>

      <input ref={imageInput} type="file" accept="image/*" hidden onChange={(e) => { onImageFile(e.target.files[0]); e.target.value = ''; }} />
      {showSig && <SignatureModal onClose={() => setShowSig(false)} onDone={onSignature} recent={recentSigs} />}
    </div>
  );
}
