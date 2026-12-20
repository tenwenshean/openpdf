import { useEffect, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import DropZone from '../components/DropZone.jsx';
import FileBar from '../components/FileBar.jsx';
import Thumb from '../components/Thumb.jsx';
import { usePdf } from '../lib/usePdf.js';
import { downloadBlob, baseName, friendlyError } from '../lib/pdf.js';
import { toast } from '../lib/toast.js';

export default function OrganizeTool() {
  const { pdf, loading, load, reset } = usePdf();
  const [pages, setPages] = useState([]); // { src: index, rot: 0|90|180|270 }
  const [busy, setBusy] = useState(false);
  const dragFrom = useRef(null);

  useEffect(() => {
    setPages(pdf ? Array.from({ length: pdf.numPages }, (_, i) => ({ src: i, rot: 0, key: i })) : []);
  }, [pdf]);

  if (!pdf) return <DropZone onFiles={([f]) => load(f)} title={loading ? 'Opening…' : 'Drop a PDF to organize'} />;

  const update = (i, fn) => setPages((s) => s.map((p, j) => (j === i ? fn(p) : p)));
  const move = (from, to) =>
    setPages((s) => {
      if (to < 0 || to >= s.length || from === to) return s;
      const c = [...s];
      const [x] = c.splice(from, 1);
      c.splice(to, 0, x);
      return c;
    });

  const save = async () => {
    setBusy(true);
    try {
      const src = await PDFDocument.load(pdf.bytes);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, pages.map((p) => p.src));
      copied.forEach((pg, i) => {
        const base = pg.getRotation().angle || 0;
        pg.setRotation(degrees((base + pages[i].rot) % 360));
        out.addPage(pg);
      });
      downloadBlob(await out.save(), `${baseName(pdf.name)}_organized.pdf`);
      toast('Organized PDF downloaded', 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const changed = pages.length !== pdf.numPages || pages.some((p, i) => p.src !== i || p.rot);

  return (
    <div className="stack">
      <FileBar pdf={pdf} onClose={reset} />
      <p className="muted">Drag pages to reorder (or use the arrows on phones). Rotate or delete any page, then save.</p>
      <div className="page-grid">
        {pages.map((p, i) => (
          <div
            key={p.key}
            className="page-tile org"
            draggable
            onDragStart={() => (dragFrom.current = i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); move(dragFrom.current, i); }}
          >
            <Thumb doc={pdf.doc} pageIndex={p.src} rotation={p.rot} width={120} />
            <span className="page-num">{i + 1}</span>
            <div className="tile-tools">
              <button className="icon-btn" title="Move earlier" onClick={() => move(i, i - 1)} disabled={i === 0}>←</button>
              <button className="icon-btn" title="Rotate left" onClick={() => update(i, (q) => ({ ...q, rot: (q.rot + 270) % 360 }))}>⟲</button>
              <button className="icon-btn" title="Rotate right" onClick={() => update(i, (q) => ({ ...q, rot: (q.rot + 90) % 360 }))}>⟳</button>
              <button className="icon-btn danger" title="Delete page" disabled={pages.length === 1} onClick={() => setPages((s) => s.filter((_, j) => j !== i))}>🗑</button>
              <button className="icon-btn" title="Move later" onClick={() => move(i, i + 1)} disabled={i === pages.length - 1}>→</button>
            </div>
          </div>
        ))}
      </div>
      <div className="actionbar">
        <button className="btn ghost" onClick={() => setPages(Array.from({ length: pdf.numPages }, (_, i) => ({ src: i, rot: 0, key: i })))} disabled={!changed}>Reset</button>
        <span className="muted">{pages.length} of {pdf.numPages} pages</span>
        <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save & download'}</button>
      </div>
    </div>
  );
}
