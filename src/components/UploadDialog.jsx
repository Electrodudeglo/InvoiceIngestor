import { useEffect, useRef } from 'react';
import { SAMPLE_FILES } from '../data.js';

// Demo mode: instead of uploading a real file, explain how AI reading would work
// and let the viewer "upload" one of the sample invoices with a simulated reading.
export default function UploadDialog({ desk }) {
  const { uploadOpen, setUploadOpen, uploadSample } = desk;
  const ref = useRef(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (uploadOpen && !d.open) d.showModal();
    if (!uploadOpen && d.open) d.close();
  }, [uploadOpen]);

  return (
    <dialog ref={ref} className="updlg" onClose={() => setUploadOpen(false)} aria-labelledby="updlg-title">
      <div className="updlg-head">
        <h2 id="updlg-title">Uploading is switched off in this demo</h2>
        <button className="ghost small" aria-label="Close" onClick={() => setUploadOpen(false)}>✕</button>
      </div>
      <p>In a live version, an uploaded PDF or photo of an invoice would be read by an <b>AI vision model</b>:</p>
      <ol className="steps">
        <li>The server sends the document to the model with a strict JSON schema: supplier, invoice number, date, PO number, line items, net, VAT and total.</li>
        <li>The model returns those fields plus a confidence score for each one. Blurred, faded or handwritten values get lower scores.</li>
        <li>The <b>same matching rules</b> you see here then decide: the AI only reads the invoice, it never approves it.</li>
        <li>If the model can't read a document, a person can try again or type it in by hand, and it is checked the same way.</li>
      </ol>
      <p className="muted">No AI service or database is connected here, so nothing you do leaves your browser. Pick a sample to see what would happen. The reading is simulated with the result the model would be expected to return.</p>
      <div className="samples">
        {SAMPLE_FILES.map(s => (
          <button key={s.key} className="sample" onClick={() => uploadSample(s.key)}>
            <span className="t">{s.file}</span>
            <span className="s">{s.kind} · {s.expect}</span>
          </button>
        ))}
      </div>
    </dialog>
  );
}
