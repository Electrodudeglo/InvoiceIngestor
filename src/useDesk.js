// All the state and behaviour of the invoice desk, kept apart from the layout
// so different front-end designs can share it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { seed, poolInvoice, now, r2, SRC, SAMPLE_FILES } from './data.js';
import { evaluateAll, canonicalSupplier } from './rules.js';

const normPo = s => {
  const m = String(s || '').toUpperCase().match(/PO[\s\-#:]*([0-9]{3,})/) || String(s || '').match(/^\s*([0-9]{5})\s*$/);
  return m ? 'PO-' + m[1] : null;
};

// Turn the AI's extraction JSON into an invoice record.
function fromExtraction(inv, d) {
  const lines = (d.lines || []).map(l => ({ sku: l.product_code || '', desc: l.description, qty: Number(l.quantity) || 0, price: Number(l.unit_price) || 0 }));
  const c = d.confidence || {};
  return {
    ...inv, pending: false,
    supplier: canonicalSupplier(d.supplier_name || 'Unknown supplier'),
    supplierRaw: d.supplier_name,
    invNo: d.invoice_number || '—', date: d.invoice_date || '—',
    po: normPo(d.po_number), poRaw: d.po_number,
    vatRate: Number(d.vat_rate) || 0, net: r2(Number(d.net) || 0), vat: r2(Number(d.vat) || 0), total: r2(Number(d.total) || 0),
    lines,
    conf: { supplier: c.supplier ?? .9, invNo: c.invoice_number ?? .9, date: c.invoice_date ?? .9, po: c.po_number ?? .9, net: c.net ?? .9, vat: c.vat ?? .9, total: c.total ?? .9 },
  };
}

const FULL = { supplier: 1, invNo: 1, date: 1, po: 1, net: 1, vat: 1, total: 1 };
// An invoice typed in by a person: every field is as certain as the typist.
function manualInvoice(inv, m) {
  return { ...inv, ...m, pending: false, error: undefined, manual: true, conf: { ...FULL } };
}

export function useDesk() {
  const [invs, setInvs] = useState(seed);
  const [stage, setStage] = useState(() => Object.fromEntries(seed().map(i => [i.id, 'inbox'])));
  const [edits, setEdits] = useState({});
  const [dec, setDec] = useState({});
  const [settings, setSettings] = useState({ tol: 2, conf: 85 });
  const [mode, setMode] = useState(false); // false | 'one' | 'all'
  const [sel, setSel] = useState('i1');
  const [log, setLog] = useState([{ t: now(), m: '8 invoices waiting: 4 from the accounts mailbox, 3 scanned from post, 1 from a supplier portal.' }]);
  const [n, setN] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false); // the 'how AI reading works' dialog
  const [manualOpen, setManualOpen] = useState(null); // id of the invoice whose hand-entry form is open
  const inflight = useRef({});
  const attempts = useRef({}); // simulated reading attempts, per invoice

  const L = m => setLog(l => [{ t: now(), m }, ...l].slice(0, 80));
  const R = useMemo(() => evaluateAll(invs, stage, edits, dec, settings), [invs, stage, edits, dec, settings]);

  // Simulated AI reading. In a live build this is where the file would be sent to a
  // vision model (see README); here the expected JSON is already written in data.js.
  function extract(inv) {
    const sample = SAMPLE_FILES.find(x => x.key === inv.sampleKey);
    const tries = (attempts.current[inv.id] = (attempts.current[inv.id] || 0) + 1);
    L(`${inv.file}: reading (simulated AI)…`);
    setTimeout(() => {
      if (sample.failFirst && tries === 1) {
        setInvs(v => v.map(x => (x.id === inv.id ? { ...x, pending: false, supplier: 'Unread document', error: sample.failFirst, conf: {} } : x)));
        L(`${inv.file}: could not be read (${sample.failFirst}).`);
      } else {
        const next = { ...fromExtraction(inv, sample.reading), error: undefined };
        setInvs(v => v.map(x => (x.id === inv.id ? next : x)));
        L(`${inv.file}: read as ${next.supplier} ${next.invNo}, ${next.lines.length} lines, total £${next.total.toFixed(2)}.`);
      }
      setStage(s => ({ ...s, [inv.id]: 'matching' }));
    }, 1600);
  }

  // The processing loop: inbox -> reading -> matching -> done, one invoice at a time.
  useEffect(() => {
    if (!mode) return;
    const act = invs.find(i => stage[i.id] === 'reading' || stage[i.id] === 'matching');
    if (act) {
      if (stage[act.id] === 'reading' && act.pending) {
        if (!inflight.current[act.id]) { inflight.current[act.id] = true; extract(act); }
        return;
      }
      const nx = stage[act.id] === 'reading' ? 'matching' : 'done';
      const t = setTimeout(() => {
        const ns = { ...stage, [act.id]: nx };
        setStage(ns);
        if (nx === 'done') {
          const r = evaluateAll(invs, ns, edits, dec, settings)[act.id];
          L(r.auto === 'approved'
            ? `${act.invNo} (${act.supplier}) matched PO and delivery. Posted to accounts, no retyping.`
            : `${act.invNo} (${act.supplier}) sent to review: ${r.problems.join(', ')}.`);
          if (mode === 'one' || (mode === 'uploads' && !invs.some(i => i.id !== act.id && i.source === 'upload' && stage[i.id] === 'inbox'))) setMode(false);
        }
      }, nx === 'matching' ? 1100 : 800);
      return () => clearTimeout(t);
    }
    // Uploaded files jump the queue so you see them read straight away.
    // After an upload ('uploads' mode) only the uploaded files are processed.
    const nxt = invs.find(i => stage[i.id] === 'inbox' && i.source === 'upload') || (mode === 'uploads' ? null : invs.find(i => stage[i.id] === 'inbox'));
    if (nxt) {
      const t = setTimeout(() => { setStage(x => ({ ...x, [nxt.id]: 'reading' })); setSel(nxt.id); }, 250);
      return () => clearTimeout(t);
    }
    setMode(false);
  }, [mode, stage, invs]); // eslint-disable-line react-hooks/exhaustive-deps

  const arrive = () => {
    const inv = poolInvoice(n);
    setInvs(v => [...v, inv]); setStage(x => ({ ...x, [inv.id]: 'inbox' })); setN(n + 1); setSel(inv.id);
    L(`New invoice arrived: ${inv.file} (${SRC[inv.source]}).`);
  };

  // "Upload" one of the sample documents in public/samples.
  const uploadSample = key => {
    const sample = SAMPLE_FILES.find(x => x.key === key);
    const id = 'u' + Date.now();
    const inv = {
      id, sampleKey: key, source: 'upload', file: sample.file, fileUrl: `${import.meta.env.BASE_URL}samples/${sample.file}`, mime: sample.mime,
      received: now(), pending: true, supplier: 'Waiting to be read', invNo: '—', date: '—', po: null,
      lines: [], net: 0, vat: 0, vatRate: 0, total: 0, conf: {},
    };
    setInvs(v => [...v, inv]);
    setStage(x => ({ ...x, [id]: 'inbox' }));
    setSel(id);
    setUploadOpen(false);
    L(`Uploaded ${sample.file} (demo file).`);
    setMode(md => md || 'uploads');
  };

  const reset = () => {
    const sd = seed();
    setInvs(sd); setStage(Object.fromEntries(sd.map(i => [i.id, 'inbox']))); setEdits({}); setDec({});
    setMode(false); setSel('i1'); setN(1); inflight.current = {}; attempts.current = {}; setManualOpen(null);
    setLog([{ t: now(), m: 'Demo reset.' }]);
  };

  const decide = (id, a, msg) => { setDec(d => ({ ...d, [id]: { a } })); L(msg); };
  const undo = id => {
    setDec(d => { const c = { ...d }; delete c[id]; return c; });
    L(`Decision on ${invs.find(i => i.id === id).invNo} undone.`);
  };
  const edit = (id, patch, msg) => { setEdits(x => ({ ...x, [id]: { ...x[id], ...patch } })); L(msg); };

  // Fallback 1: send the document to the AI again (e.g. after a timeout).
  const retry = id => {
    const inv = invs.find(i => i.id === id);
    if (!inv?.sampleKey) { L('The original file is not available to read again.'); return; }
    inflight.current[id] = false;
    setInvs(v => v.map(x => (x.id === id ? { ...x, pending: true, error: undefined, supplier: 'Reading again', conf: {} } : x)));
    setStage(s => ({ ...s, [id]: 'reading' }));
    setSel(id);
    setMode(m => m || 'uploads');
    L(`${inv.file}: trying to read it again.`);
  };

  // Fallback 2: a person types the invoice in; it then goes through the same checks.
  const enterManually = (id, data) => {
    setInvs(v => v.map(x => (x.id === id ? manualInvoice(x, data) : x)));
    setEdits(e => { const c = { ...e }; delete c[id]; return c; });
    setDec(d => { const c = { ...d }; delete c[id]; return c; });
    setStage(s => ({ ...s, [id]: 'done' }));
    setManualOpen(null);
    L(`${data.invNo} (${data.supplier}) typed in by hand, ${data.lines.length} lines, total £${data.total.toFixed(2)}. Re-checked.`);
  };

  const done = invs.filter(i => stage[i.id] === 'done');
  const straight = done.filter(i => R[i.id].final === 'approved');
  const waiting = done.filter(i => R[i.id].final === 'review');
  const posted = done.filter(i => ['approved', 'manual', 'fixed'].includes(R[i.id].final));
  const hasInbox = invs.some(i => stage[i.id] === 'inbox');

  const csv = ['supplier,invoice_no,date,po,site,cost_centre,net,vat,total,route',
    ...posted.map(i => {
      const x = R[i.id];
      return [x.e.supplier, x.e.invNo, x.e.date, x.e.po, x.po?.site, x.po?.cc, x.e.net.toFixed(2), x.e.vat.toFixed(2), x.e.total.toFixed(2), x.final === 'approved' ? 'auto' : 'reviewed']
        .map(v => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(',');
    })].join('\n');

  return {
    invs, stage, R, edits, settings, setSettings, mode, setMode, sel, setSel, log,
    arrive, uploadSample, uploadOpen, setUploadOpen, reset, decide, undo, edit, retry, enterManually, manualOpen, setManualOpen,
    stats: { done, straight, waiting, posted, hasInbox }, csv,
  };
}
