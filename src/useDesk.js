// All the state and behaviour of the invoice desk, kept apart from the layout
// so different front-end designs can share it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { seed, poolInvoice, now, r2, SRC, setPurchaseOrders } from './data.js';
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

const FULL = { supplier: 1, invNo: 1, date: 1, po: 1, net: 1, vat: 1, total: 1 };
// An invoice typed in by a person: every field is as certain as the typist.
function manualInvoice(inv, m) {
  return { ...inv, ...m, pending: false, error: undefined, manual: true, conf: { ...FULL } };
}

const STATUS = { approved: 'posted', review: 'review', manual: 'approved_manual', fixed: 'fixed', rejected: 'rejected' };

function whenLabel(iso) {
  const d = new Date(iso), t = new Date();
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  return d.toDateString() === t.toDateString() ? hm : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + hm;
}

// A row from the inv_invoices table, back into an invoice record.
function fromRow(row) {
  const base = {
    id: 'db-' + row.id, dbId: row.id, storagePath: row.storage_path, source: 'upload', file: row.file_name,
    fileUrl: row.file_url, mime: row.mime_type, received: whenLabel(row.created_at), restored: true,
  };
  if (row.manual_entry) return manualInvoice(base, row.manual_entry);
  if (row.extraction) return fromExtraction(base, row.extraction);
  return { ...base, pending: false, supplier: 'Unread document', invNo: '—', date: '—', po: null, lines: [], net: 0, vat: 0, vatRate: 0, total: 0, conf: {}, error: row.read_error || 'Not read' };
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
  const [ai, setAi] = useState({ checked: false, openai: false, model: '', supabase: false });
  const [poVersion, setPoVersion] = useState(0);
  const [manualOpen, setManualOpen] = useState(null); // id of the invoice whose hand-entry form is open
  const inflight = useRef({});
  const saved = useRef({}); // last outcome written to the database, per invoice

  const L = m => setLog(l => [{ t: now(), m }, ...l].slice(0, 80));
  const R = useMemo(() => evaluateAll(invs, stage, edits, dec, settings), [invs, stage, edits, dec, settings, poVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // On start: check the server, then load POs and saved uploads from Supabase if it is connected.
  useEffect(() => {
    (async () => {
      let h;
      try { h = await (await fetch('/api/health')).json(); } catch { setAi({ checked: true, openai: false, model: '', offline: true }); return; }
      setAi({ checked: true, ...h });
      if (!h.supabase) return;
      try {
        const p = await (await fetch('/api/pos')).json();
        if (p.pos) { setPurchaseOrders(p.pos, p.deliv); setPoVersion(v => v + 1); L(`Loaded ${Object.keys(p.pos).length} purchase orders and their deliveries from Supabase.`); }
        const { invoices = [] } = await (await fetch('/api/invoices')).json();
        if (invoices.length) {
          const rows = invoices.map(r => ({ row: r, inv: fromRow(r) }));
          setInvs(v => [...v, ...rows.map(x => x.inv)]);
          setStage(s => ({ ...s, ...Object.fromEntries(rows.map(x => [x.inv.id, 'done'])) }));
          setEdits(e => ({ ...e, ...Object.fromEntries(rows.filter(x => x.row.corrections && Object.keys(x.row.corrections).length).map(x => [x.inv.id, x.row.corrections])) }));
          setDec(d => ({ ...d, ...Object.fromEntries(rows.filter(x => x.row.decision).map(x => [x.inv.id, { a: x.row.decision }])) }));
          rows.forEach(x => { saved.current[x.inv.id] = 'restored:' + x.row.status + ':' + (x.row.decision || ''); });
          L(`Restored ${invoices.length} uploaded invoice${invoices.length > 1 ? 's' : ''} from Supabase.`);
        }
      } catch (err) { L(`Could not load from Supabase: ${err.message}`); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Write each stored invoice's outcome (rules result, reviewer decision, corrections) back to the database.
  useEffect(() => {
    for (const inv of invs) {
      if (!inv.dbId || stage[inv.id] !== 'done') continue;
      const r = R[inv.id], status = STATUS[r.final], decision = dec[inv.id]?.a || null, corrections = edits[inv.id] || {};
      const manual = inv.manual ? { supplier: inv.supplier, invNo: inv.invNo, date: inv.date, po: inv.po, vatRate: inv.vatRate, net: inv.net, vat: inv.vat, total: inv.total, lines: inv.lines } : undefined;
      const sig = JSON.stringify([status, decision, corrections, manual || null]);
      // Just loaded from the database with the same outcome: nothing to write.
      if (saved.current[inv.id] === `restored:${status}:${decision || ''}`) { saved.current[inv.id] = sig; continue; }
      if (saved.current[inv.id] === sig) continue;
      saved.current[inv.id] = sig;
      fetch('/api/invoices/' + inv.dbId, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, problems: r.problems, decision, corrections, manual, message: `Status ${status}${r.problems.length ? ': ' + r.problems.join(', ') : ''}${decision ? ` (reviewer: ${decision})` : ''}` }),
      }).catch(() => {});
    }
  }, [invs, stage, R, dec, edits]);

  async function extract(inv) {
    L(`${inv.file}: sending to ${ai.model || 'OpenAI'} to read…`);
    try {
      let res;
      if (inv.dbId) {
        res = await fetch(`/api/invoices/${inv.dbId}/retry`, { method: 'POST' });
      } else {
        const fd = new FormData();
        fd.append('file', inv.blob, inv.file);
        res = await fetch('/api/extract', { method: 'POST', body: fd });
      }
      const j = await res.json().catch(() => ({}));
      if (j.record) {
        inv = { ...inv, dbId: j.record.id, storagePath: j.record.storage_path };
        setInvs(v => v.map(x => (x.id === inv.id ? { ...x, dbId: j.record.id, storagePath: j.record.storage_path } : x)));
        L(`${inv.file}: saved to Supabase Storage.`);
      }
      if (!res.ok) throw new Error(j.error || `Server returned ${res.status}`);
      const next = { ...fromExtraction(inv, j.invoice), error: undefined };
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
    setMode(md => md || 'uploads');
  };

  // Reset the demo invoices; uploads saved in the database stay.
  const reset = () => {
    const sd = seed(), keep = invs.filter(i => i.dbId && stage[i.id] === 'done');
    const ids = new Set(keep.map(i => i.id)), only = o => Object.fromEntries(Object.entries(o).filter(([k]) => ids.has(k)));
    setInvs([...sd, ...keep]); setStage(Object.fromEntries([...sd.map(i => [i.id, 'inbox']), ...keep.map(i => [i.id, 'done'])]));
    setEdits(only(edits)); setDec(only(dec));
    setMode(false); setSel('i1'); setN(1); inflight.current = {};
    setLog([{ t: now(), m: 'Simulator reset.' }]);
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
    if (!inv || (!inv.blob && !inv.dbId)) { L('The original file is not available to read again.'); return; }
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
    invs, stage, R, edits, settings, setSettings, mode, setMode, sel, setSel, log, ai,
    arrive, upload, reset, decide, undo, edit, retry, enterManually, manualOpen, setManualOpen,
    stats: { done, straight, waiting, posted, hasInbox }, csv,
  };
}
