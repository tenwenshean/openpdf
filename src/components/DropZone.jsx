import { useRef, useState } from 'react';

const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

export default function DropZone({ onFiles, multiple = false, title, hint, compact = false }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);

  const take = (list) => {
    const files = [...list].filter(isPdf);
    if (!files.length) return;
    onFiles(multiple ? files : [files[0]]);
  };

  return (
    <div
      data-dropzone
      className={`dropzone ${over ? 'over' : ''} ${compact ? 'compact' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
      onDragLeave={() => { if (--depth.current <= 0) { depth.current = 0; setOver(false); } }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); take(e.dataTransfer.files); }}
    >
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        multiple={multiple}
        hidden
        onChange={(e) => { take(e.target.files); e.target.value = ''; }}
      />
      <svg className="dz-icon" viewBox="0 0 48 48" aria-hidden="true">
        <path d="M14 6h14l10 10v24a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M24 33V21m-5 5 5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="dz-title">{title || (multiple ? 'Drop PDF files here' : 'Drop a PDF here')}</div>
      <div className="dz-hint">{hint || <>or <u>click to choose</u>{multiple ? ' — you can pick several' : ''}</>}</div>
    </div>
  );
}
