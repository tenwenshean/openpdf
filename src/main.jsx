import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/dancing-script/600.css';
import './styles.css';
import App from './App.jsx';

// Stop the browser from opening a PDF when it's dropped outside a drop zone.
['dragover', 'drop'].forEach((evt) =>
  window.addEventListener(evt, (e) => {
    if (!e.target.closest?.('[data-dropzone]')) e.preventDefault();
  })
);

createRoot(document.getElementById('root')).render(<App />);
