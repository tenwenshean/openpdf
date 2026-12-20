import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import DropZone from '../components/DropZone.jsx';
import Thumb from '../components/Thumb.jsx';
import { openPdfJs, readFile, downloadBlob, formatSize, friendlyError } from '../lib/pdf.js';
import { toast } from '../lib/toast.js';

let uid = 0;

export default function MergeTool() {
  const [files, setFiles] = useState([]); // { id, name, size, bytes, doc, numPages }
  const [busy, setBusy] = useState(false);
  const [outName, setOutName] = useState('merged');
  const dragId = useRef(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  useEffect(() => () => filesRef.current.forEach((f) => f.doc.destroy()), []);

  const add = async (list) => {
    for (const file of list) {
      try {
        const bytes = await readFile(file);
        const doc = await openPdfJs(bytes);
        setFiles((s) => [...s, { id: ++uid, name: file.name, size: file.size, bytes, doc, numPages: doc.numPages }]);
      } catch (e) {
        toast(`${file.name}: ${friendlyError(e)}`, 'error');
      }
    }
  };

  const move = (i, d) =>
    setFiles((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const c = [...s];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  const remove = (id) =>
    setFiles((s) => {
      s.find((f) => f.id === id)?.doc.destroy();
      return s.filter((f) => f.id !== id);
    });

  const onDrop = (targetId) => {
    const from = files.findIndex((f) => f.id === dragId.current);
    const to = files.findIndex((f) => f.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const c = [...files];
    const [item] = c.splice(from, 1);
    c.splice(to, 0, item);
    setFiles(c);
  };

  const merge = async () => {
    setBusy(true);
    try {
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await PDFDocument.load(f.bytes);
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
      }
      const bytes = await out.save();
      downloadBlob(bytes, `${(outName || 'merged').replace(/\.pdf$/i, '')}.pdf`);
      toast('Merged PDF downloaded', 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalPages = files.reduce((n, f) => n + f.numPages, 0);

  if (!files.length) return <DropZone multiple onFiles={add} title="Drop the PDFs you want to merge" />;

  return (
    <div className="stack">
      <p className="muted">Drag cards (or use the arrows) to set the order. Files are merged top-left to bottom-right.</p>
      <div className="merge-grid">
        {files.map((f, i) => (
          <div
            key={f.id}
            className="merge-card"
            draggable
            onDragStart={() => (dragId.current = f.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); onDrop(f.id); }}
          >
            <div className="order-badge">{i + 1}</div>
            <button className="icon-btn remove" onClick={() => remove(f.id)} aria-label={`Remove ${f.name}`}>✕</button>
            <Thumb doc={f.doc} pageIndex={0} width={130} />
            <div className="card-name" title={f.name}>{f.name}</div>
            <div className="card-meta">{f.numPages} pages · {formatSize(f.size)}</div>
            <div className="card-actions">
              <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move earlier">←</button>
              <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === files.length - 1} aria-label="Move later">→</button>
            </div>
          </div>
        ))}
        <DropZone multiple compact onFiles={add} title="Add more" hint="drop or click" />
      </div>
      <div className="actionbar">
        <label className="field inline">
          <span>File name</span>
          <input value={outName} onChange={(e) => setOutName(e.target.value)} />
        </label>
        <span className="muted">{files.length} files · {totalPages} pages</span>
        <button className="btn primary" disabled={files.length < 2 || busy} onClick={merge}>
          {busy ? 'Merging…' : 'Merge & download'}
        </button>
      </div>
    </div>
  );
}
