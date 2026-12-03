// All the state and behaviour of the invoice desk, kept apart from the layout
// so different front-end designs can share it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { seed, poolInvoice, now, r2, SRC } from './data.js';
import { evaluateAll, canonicalSupplier } from './rules.js';

const normPo = s => {
  const m = String(s || '').toUpperCase().match(/PO[\s\-#:]*([0-9]{3,})/) || String(s || '').match(/^\s*([0-9]{5})\s*$/);
  return m ? 'PO-' + m[1] : null;
};

// Turn the server's extraction JSON into an invoice record.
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
  const [ai, setAi] = useState({ checked: false, openai: false, model: '' });
  const inflight = useRef({});

  const L = m => setLog(l => [{ t: now(), m }, ...l].slice(0, 80));
  const R = useMemo(() => evaluateAll(invs, stage, edits, dec, settings), [invs, stage, edits, dec, settings]);

  useEffect(() => {
    fetch('/api/health').then(r => r.json()).then(j => setAi({ checked: true, ...j })).catch(() => setAi({ checked: true, openai: false, model: '', offline: true }));
  }, []);

  async function extract(inv) {
    L(`${inv.file}: sending to ${ai.model || 'OpenAI'} to read…`);
    try {
      const fd = new FormData();
      fd.append('file', inv.blob, inv.file);
      const res = await fetch('/api/extract', { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Server returned ${res.status}`);
      const next = fromExtraction(inv, j.invoice);
      setInvs(v => v.map(x => (x.id === inv.id ? next : x)));
      L(`${inv.file}: read as ${next.supplier} ${next.invNo}, ${next.lines.length} lines, total £${next.total.toFixed(2)}.`);
    } catch (err) {
      setInvs(v => v.map(x => (x.id === inv.id ? { ...x, pending: false, supplier: 'Unread document', error: err.message, conf: {} } : x)));
      L(`${inv.file}: could not be read (${err.message}).`);
    }
    setStage(s => ({ ...s, [inv.id]: 'matching' }));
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
          if (mode === 'one') setMode(false);
        }
      }, nx === 'matching' ? 1100 : 800);
      return () => clearTimeout(t);
    }
    // Uploaded files jump the queue so you see them read straight away.
    const nxt = invs.find(i => stage[i.id] === 'inbox' && i.source === 'upload') || invs.find(i => stage[i.id] === 'inbox');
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

  const upload = files => {
    const list = [...files].filter(f => /pdf|image\//.test(f.type) || /\.(pdf|png|jpe?g|webp)$/i.test(f.name));
    if (!list.length) { L('Only PDFs and images (PNG, JPG, WEBP) can be read.'); return; }
    const made = list.map((f, i) => ({
      id: 'u' + Date.now() + i, source: 'upload', file: f.name, blob: f, fileUrl: URL.createObjectURL(f),
      mime: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : 'image/*'),
      received: now(), pending: true, supplier: 'Waiting to be read', invNo: '—', date: '—', po: null,
      lines: [], net: 0, vat: 0, vatRate: 0, total: 0, conf: {},
    }));
    setInvs(v => [...v, ...made]);
    setStage(x => ({ ...x, ...Object.fromEntries(made.map(m => [m.id, 'inbox'])) }));
    setSel(made[0].id);
    made.forEach(m => L(`Uploaded ${m.file}.`));
    setMode(md => md || 'all');
  };

  const reset = () => {
    const sd = seed();
    setInvs(sd); setStage(Object.fromEntries(sd.map(i => [i.id, 'inbox']))); setEdits({}); setDec({});
    setMode(false); setSel('i1'); setN(1); inflight.current = {};
    setLog([{ t: now(), m: 'Simulator reset.' }]);
  };

  const decide = (id, a, msg) => { setDec(d => ({ ...d, [id]: { a } })); L(msg); };
  const undo = id => {
    setDec(d => { const c = { ...d }; delete c[id]; return c; });
    L(`Decision on ${invs.find(i => i.id === id).invNo} undone.`);
  };
  const edit = (id, patch, msg) => { setEdits(x => ({ ...x, [id]: { ...x[id], ...patch } })); L(msg); };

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
    invs, stage, R, edits, settings, setSettings, mode, setMode, sel, setSel, log, ai,
    arrive, upload, reset, decide, undo, edit,
    stats: { done, straight, waiting, posted, hasInbox }, csv,
  };
}
