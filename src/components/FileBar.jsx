import { formatSize } from '../lib/pdf.js';

export default function FileBar({ pdf, onClose, children }) {
  return (
    <div className="filebar">
      <div className="filebar-info">
        <span className="file-badge">PDF</span>
        <div>
          <div className="file-name" title={pdf.name}>{pdf.name}</div>
          <div className="file-meta">{pdf.numPages} page{pdf.numPages === 1 ? '' : 's'} · {formatSize(pdf.size)}</div>
        </div>
      </div>
      <div className="filebar-actions">
        {children}
        <button className="btn ghost small" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
