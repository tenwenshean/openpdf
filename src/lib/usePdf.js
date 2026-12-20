import { useCallback, useEffect, useRef, useState } from 'react';
import { openPdfJs, readFile, friendlyError } from './pdf.js';
import { toast } from './toast.js';

/** Loads one PDF into memory (bytes + pdf.js document). Cleans up on unmount. */
export function usePdf() {
  const [pdf, setPdf] = useState(null); // { name, size, bytes, doc, numPages }
  const [loading, setLoading] = useState(false);
  const docRef = useRef(null);

  const load = useCallback(async (file) => {
    setLoading(true);
    try {
      const bytes = await readFile(file);
      const doc = await openPdfJs(bytes);
      docRef.current?.destroy();
      docRef.current = doc;
      setPdf({ name: file.name, size: file.size, bytes, doc, numPages: doc.numPages });
    } catch (e) {
      toast(friendlyError(e), 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    docRef.current?.destroy();
    docRef.current = null;
    setPdf(null);
  }, []);

  useEffect(() => () => docRef.current?.destroy(), []);
  return { pdf, loading, load, reset };
}
