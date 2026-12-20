import { useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { zipSync } from 'fflate';
import DropZone from '../components/DropZone.jsx';
import FileBar from '../components/FileBar.jsx';
import Thumb from '../components/Thumb.jsx';
import { usePdf } from '../lib/usePdf.js';
import { downloadBlob, parseRanges, baseName, friendlyError } from '../lib/pdf.js';
import { toast } from '../lib/toast.js';

const MODES = [
  { id: 'select', label: 'Extract selected pages', hint: 'Tap pages below to pick them. They are saved as one new PDF.' },
  { id: 'ranges', label: 'Split by ranges', hint: 'Each range becomes its own PDF, e.g. 1-3, 4-6, 7-' },
  { id: 'every', label: 'Split every N pages', hint: 'Cut the document into equal chunks.' },
  { id: 'each', label: 'Every page separately', hint: 'One PDF per page, delivered as a ZIP.' },
];

async function buildPart(src, indices) {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  pages.forEach((p) => out.addPage(p));
  return out.save();
}

export default function SplitTool() {
  const { pdf, loading, load, reset } = usePdf();
  const [mode, setMode] = useState('select');
  const [selected, setSelected] = useState(new Set());
  const [ranges, setRanges] = useState('');
  const [everyN, setEveryN] = useState(2);
  const [busy, setBusy] = useState(false);

  if (!pdf) return <DropZone onFiles={([f]) => load(f)} title={loading ? 'Opening…' : 'Drop a PDF to split'} />;

  const n = pdf.numPages;
  const toggle = (i) =>
    setSelected((s) => {
      const c = new Set(s);
      c.has(i) ? c.delete(i) : c.add(i);
      return c;
    });

  const run = async () => {
    setBusy(true);
    try {
      const src = await PDFDocument.load(pdf.bytes);
      const name = baseName(pdf.name);
      let groups = [];
      if (mode === 'select') {
        if (!selected.size) throw new Error('Select at least one page first.');
        groups = [[...selected].sort((a, b) => a - b)];
      } else if (mode === 'ranges') {
        groups = ranges.split(/[;,]/).map((r) => r.trim()).filter(Boolean).map((r) => parseRanges(r, n));
        if (!groups.length) throw new Error('Enter at least one range, e.g. 1-3, 4-6');
      } else if (mode === 'every') {
        const k = Math.max(1, Math.floor(everyN));
        for (let i = 0; i < n; i += k) groups.push(Array.from({ length: Math.min(k, n - i) }, (_, j) => i + j));
      } else {
        groups = Array.from({ length: n }, (_, i) => [i]);
      }

      const label = (g) => (g.length === 1 ? `p${g[0] + 1}` : `p${g[0] + 1}-${g[g.length - 1] + 1}`);
      if (groups.length === 1) {
        downloadBlob(await buildPart(src, groups[0]), `${name}_${label(groups[0])}.pdf`);
      } else {
        const files = {};
        for (const g of groups) files[`${name}_${label(g)}.pdf`] = await buildPart(src, g);
        downloadBlob(zipSync(files, { level: 0 }), `${name}_split.zip`, 'application/zip');
      }
      toast(groups.length === 1 ? 'PDF downloaded' : `${groups.length} PDFs downloaded as a ZIP`, 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const m = MODES.find((x) => x.id === mode);

  return (
    <div className="stack">
      <FileBar pdf={pdf} onClose={reset} />
      <div className="segmented" role="radiogroup">
        {MODES.map((x) => (
          <button key={x.id} role="radio" aria-checked={mode === x.id} className={mode === x.id ? 'on' : ''} onClick={() => setMode(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <p className="muted">{m.hint}</p>

      {mode === 'ranges' && (
        <label className="field">
          <span>Ranges (pages 1–{n})</span>
          <input value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="1-3, 4-6, 7-" inputMode="numeric" />
        </label>
      )}
      {mode === 'every' && (
        <label className="field inline">
          <span>Pages per file</span>
          <input type="number" min="1" max={n} value={everyN} onChange={(e) => setEveryN(+e.target.value)} style={{ width: 90 }} />
          <span className="muted">→ {Math.ceil(n / Math.max(1, everyN || 1))} files</span>
        </label>
      )}

      {mode === 'select' && (
        <div className="row gap">
          <button className="btn ghost small" onClick={() => setSelected(new Set(Array.from({ length: n }, (_, i) => i)))}>Select all</button>
          <button className="btn ghost small" onClick={() => setSelected(new Set())}>Clear</button>
          <span className="muted">{selected.size} selected</span>
        </div>
      )}

      <div className="page-grid">
        {Array.from({ length: n }, (_, i) => (
          <button
            key={i}
            className={`page-tile ${mode === 'select' ? 'selectable' : ''} ${selected.has(i) && mode === 'select' ? 'picked' : ''}`}
            onClick={() => mode === 'select' && toggle(i)}
            aria-pressed={mode === 'select' ? selected.has(i) : undefined}
          >
            <Thumb doc={pdf.doc} pageIndex={i} width={120} />
            <span className="page-num">{i + 1}</span>
            {mode === 'select' && <span className="check">{selected.has(i) ? '✓' : ''}</span>}
          </button>
        ))}
      </div>

      <div className="actionbar">
        <span className="muted">Original file stays untouched</span>
        <button className="btn primary" disabled={busy} onClick={run}>{busy ? 'Working…' : 'Split & download'}</button>
      </div>
    </div>
  );
}
