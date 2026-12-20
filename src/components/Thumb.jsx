import { useEffect, useRef, useState } from 'react';
import { thumbnail } from '../lib/pdf.js';

// Render queue so big documents don't freeze the page.
let chain = Promise.resolve();
const enqueue = (fn) => (chain = chain.then(fn, fn));

/** Lazily renders a page thumbnail when it scrolls into view. */
export default function Thumb({ doc, pageIndex, rotation = 0, width = 150 }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);

  useEffect(() => {
    let alive = true;
    setSrc(null);
    const el = ref.current;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        io.disconnect();
        enqueue(async () => {
          if (!alive) return;
          try {
            const page = await doc.getPage(pageIndex + 1);
            const url = await thumbnail(page, width * Math.min(2, window.devicePixelRatio || 1), rotation);
            if (alive) setSrc(url);
          } catch { /* document closed */ }
        });
      },
      { rootMargin: '300px' }
    );
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, [doc, pageIndex, rotation, width]);

  return (
    <div className="thumb" ref={ref} style={{ width }}>
      {src ? <img src={src} alt={`Page ${pageIndex + 1}`} draggable={false} /> : <div className="thumb-ph" />}
    </div>
  );
}
