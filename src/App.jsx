import { useState } from 'react';
import Toasts from './components/Toasts.jsx';
import EditTool from './tools/EditTool.jsx';
import MergeTool from './tools/MergeTool.jsx';
import SplitTool from './tools/SplitTool.jsx';
import OrganizeTool from './tools/OrganizeTool.jsx';
import WatermarkTool from './tools/WatermarkTool.jsx';
import { APP_NAME, REPO_URL } from './config.js';
import logo from './logo.svg';

const TOOLS = [
  { id: 'edit', label: 'Edit & Sign', icon: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4', desc: 'Add text, signatures, images and white-out' },
  { id: 'merge', label: 'Merge', icon: 'M7 4v6a4 4 0 0 0 4 4h2a4 4 0 0 1 4 4v2M17 4v6a4 4 0 0 1-4 4M4 17l3 3 3-3', desc: 'Combine several PDFs into one' },
  { id: 'split', label: 'Split', icon: 'M6 4v16M18 4v16M12 3v3m0 4v4m0 4v3', desc: 'Extract pages or split into parts' },
  { id: 'organize', label: 'Organize', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', desc: 'Reorder, rotate and delete pages' },
  { id: 'watermark', label: 'Watermark', icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z', desc: 'Stamp text or a logo on every page' },
];

function Icon({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function App() {
  const [tool, setTool] = useState('edit');
  const [session, setSession] = useState(0);
  const current = TOOLS.find((t) => t.id === tool);

  const clearAll = () => setSession((s) => s + 1);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <img src={logo} alt="" width="30" height="30" />
          <span>{APP_NAME}</span>
        </div>
        <nav className="tabs" aria-label="Tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tool === t.id ? 'active' : ''}`}
              onClick={() => setTool(t.id)}
              aria-current={tool === t.id ? 'page' : undefined}
            >
              <Icon d={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
        <div className="privacy-pill" title="All processing happens in your browser. Nothing is uploaded or stored.">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <span>Files never leave your device</span>
        </div>
      </header>

      <main className="main">
        <div className="tool-head">
          <div>
            <h1>{current.label}</h1>
            <p>{current.desc}</p>
          </div>
          <button className="btn ghost small" onClick={clearAll} title="Remove all loaded files from memory">
            Clear all files
          </button>
        </div>
        <div className="tool-body" key={`${tool}-${session}`}>
          {tool === 'edit' && <EditTool />}
          {tool === 'merge' && <MergeTool />}
          {tool === 'split' && <SplitTool />}
          {tool === 'organize' && <OrganizeTool />}
          {tool === 'watermark' && <WatermarkTool />}
        </div>
      </main>

      <footer className="footer">
        <p>
          <strong>Private by design.</strong> {APP_NAME} works entirely in your browser — your PDFs are never uploaded,
          stored or tracked. Closing or refreshing the tab erases everything. No account, no ads, no cost.
        </p>
        <p>
          Free &amp; open source (MIT)
          {REPO_URL && <> · <a href={REPO_URL} target="_blank" rel="noopener noreferrer">View the code on GitHub</a></>}
        </p>
      </footer>
      <Toasts />
    </div>
  );
}
