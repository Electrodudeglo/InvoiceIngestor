import { useMemo, useState } from 'react';
import { POS, SUPPLIERS, gbp, r2 } from '../data.js';

const blankLine = () => ({ sku: '', desc: '', qty: '', price: '' });

// Fallback when the AI can't read a document: a person types the invoice in,
// looking at the original beside the form. The result goes through the same checks.
export default function ManualEntry({ inv, r, onSave, onCancel }) {
  const start = inv.error || inv.pending ? null : r.e;
  const [f, setF] = useState(() => ({
    supplier: start?.supplier && start.supplier !== 'Unread document' ? start.supplier : '',
    invNo: start?.invNo && start.invNo !== '—' ? start.invNo : '',
    date: start?.date && start.date !== '—' ? start.date : '',
    po: start?.po || '',
    vatRate: String(start?.vatRate ?? 20),
    total: start?.total ? String(start.total) : '',
    lines: start?.lines?.length ? start.lines.map(l => ({ sku: l.sku || '', desc: l.desc, qty: String(l.qty), price: String(l.price) })) : [blankLine()],
  }));
  const [err, setErr] = useState('');
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const setLine = (i, k, v) => setF(x => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));

  const pos = useMemo(() => Object.entries(POS).filter(([, p]) => !f.supplier || p.supplier === f.supplier), [f.supplier]);
  const net = r2(f.lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0), 0));
  const vat = r2(net * (Number(f.vatRate) || 0) / 100);
  const calcTotal = r2(net + vat);

  const fillFromPo = () => {
    const p = POS[f.po];
    if (!p) return;
    setF(x => ({ ...x, supplier: x.supplier || p.supplier, lines: p.lines.map(l => ({ sku: l.sku, desc: l.desc, qty: String(l.qty), price: String(l.price) })) }));
  };

  const save = e => {
    e.preventDefault();
    const lines = f.lines.filter(l => l.desc.trim() || l.sku.trim()).map(l => ({ sku: l.sku.trim(), desc: l.desc.trim() || l.sku.trim(), qty: Number(l.qty), price: Number(l.price) }));
    if (!f.supplier.trim()) return setErr('Enter the supplier.');
    if (!f.invNo.trim()) return setErr('Enter the invoice number.');
    if (!lines.length) return setErr('Enter at least one line.');
    if (lines.some(l => !(l.qty > 0) || !(l.price >= 0))) return setErr('Every line needs a quantity above 0 and a price.');
    const total = f.total.trim() === '' ? calcTotal : Number(f.total);
    if (!Number.isFinite(total)) return setErr('The total must be a number.');
    onSave({ supplier: f.supplier.trim(), invNo: f.invNo.trim(), date: f.date.trim() || '—', po: f.po || null, vatRate: Number(f.vatRate) || 0, net, vat, total: r2(total), lines });
  };

  return (
    <form className="manual" onSubmit={save}>
      <h4>Type the invoice in</h4>
      <p className="note">Copy what is printed on the document. It will be checked against the PO and delivery like any other invoice.</p>
      <div className="mgrid">
        <label>Supplier
          <input list="suppliers" value={f.supplier} onChange={e => set('supplier', e.target.value)} required />
          <datalist id="suppliers">{SUPPLIERS.map(s => <option key={s} value={s} />)}</datalist>
        </label>
        <label>Invoice number<input value={f.invNo} onChange={e => set('invNo', e.target.value)} required /></label>
        <label>Invoice date<input value={f.date} placeholder="e.g. 1 Dec 2026" onChange={e => set('date', e.target.value)} /></label>
        <label>PO number
          <select value={f.po} onChange={e => set('po', e.target.value)}>
            <option value="">None printed</option>
            {pos.map(([k, p]) => <option key={k} value={k}>{k} · {p.supplier} · {p.site}</option>)}
          </select>
        </label>
      </div>
      {f.po && <button type="button" className="ghost small" onClick={fillFromPo}>Copy lines from {f.po}, then change anything that differs</button>}

      <table className="t mlines">
        <thead><tr><th>Code</th><th>Description</th><th className="n">Qty</th><th className="n">Unit price £</th><th className="n">Amount</th><th /></tr></thead>
        <tbody>{f.lines.map((l, i) => (
          <tr key={i}>
            <td><input aria-label={`Line ${i + 1} code`} value={l.sku} onChange={e => setLine(i, 'sku', e.target.value)} /></td>
            <td><input aria-label={`Line ${i + 1} description`} value={l.desc} onChange={e => setLine(i, 'desc', e.target.value)} /></td>
            <td><input aria-label={`Line ${i + 1} quantity`} inputMode="decimal" className="num" value={l.qty} onChange={e => setLine(i, 'qty', e.target.value)} /></td>
            <td><input aria-label={`Line ${i + 1} unit price`} inputMode="decimal" className="num" value={l.price} onChange={e => setLine(i, 'price', e.target.value)} /></td>
            <td className="n">{gbp(r2((Number(l.qty) || 0) * (Number(l.price) || 0)))}</td>
            <td><button type="button" className="ghost small" aria-label={`Remove line ${i + 1}`} disabled={f.lines.length === 1} onClick={() => set('lines', f.lines.filter((_, j) => j !== i))}>✕</button></td>
          </tr>
        ))}</tbody>
      </table>
      <button type="button" className="ghost small" onClick={() => set('lines', [...f.lines, blankLine()])}>Add a line</button>

      <div className="mtotals">
        <div>Net <b>{gbp(net)}</b></div>
        <label>VAT rate
          <select value={f.vatRate} onChange={e => set('vatRate', e.target.value)}>
            <option value="20">20%</option><option value="5">5%</option><option value="0">0%</option>
          </select>
        </label>
        <div>VAT <b>{gbp(vat)}</b></div>
        <label>Total as printed £<input inputMode="decimal" className="num" value={f.total} placeholder={calcTotal.toFixed(2)} onChange={e => set('total', e.target.value)} /></label>
      </div>
      {err && <p className="merr" role="alert">{err}</p>}
      <div className="actions">
        <button type="submit" className="okb">Save and check</button>
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
