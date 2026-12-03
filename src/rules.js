// The matching rules. Deterministic on purpose: the AI only reads the invoice,
// these rules decide whether it is clean enough to post without a person.
import { POS, DELIV, SUPPLIERS, FIELD, r2, gbp } from './data.js';

const words = s => (s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 1);

function similarity(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  A.forEach(w => { if (B.has(w)) hit++; });
  return hit / Math.max(A.size, B.size);
}

// Map a supplier name as read from the page to a known supplier.
export function canonicalSupplier(name) {
  let best = null, score = 0;
  for (const s of SUPPLIERS) {
    const sc = similarity(name, s);
    if (sc > score) { best = s; score = sc; }
  }
  return score >= 0.5 ? best : name;
}

// Find the PO line an invoice line refers to: product code first, then description.
function matchLine(po, l) {
  if (!po) return null;
  const bySku = l.sku && po.lines.find(p => p.sku.toLowerCase() === String(l.sku).toLowerCase());
  if (bySku) return bySku;
  let best = null, score = 0;
  for (const p of po.lines) {
    const sc = similarity(l.desc, p.desc);
    if (sc > score) { best = p; score = sc; }
  }
  return score >= 0.5 ? best : null;
}

export function evaluateAll(invs, stage, edits, decisions, s) {
  const out = {}, ledger = {}, seen = [];
  for (const inv of invs) {
    const ed = edits[inv.id] || {};
    const e = { ...inv, ...ed };
    const conf = { ...inv.conf };
    Object.keys(ed).forEach(k => { conf[k] = 1; });
    const po = e.po ? POS[e.po] : null;
    const checks = [];

    if (inv.error) {
      checks.push({ label: 'Document could be read', no: 'document could not be read', ok: false, d: inv.error });
    }
    checks.push({ label: 'Purchase order found', no: 'no matching PO', ok: !!po,
      d: po ? `${e.po} · ${po.site} ${po.cc === 'Cafe' ? 'cafe' : 'garden centre'}` : (e.po ? `${e.po} is not on file` : 'No PO number on the invoice') });
    if (po) checks.push({ label: 'Supplier matches the PO', no: 'supplier differs from PO', ok: po.supplier === e.supplier, d: po.supplier === e.supplier ? po.supplier : `PO is for ${po.supplier}, invoice is from ${e.supplier}` });
    const dup = seen.find(x => x.supplier === e.supplier && x.invNo === e.invNo);
    checks.push({ label: 'Not a duplicate', no: 'possible duplicate', ok: !dup, d: dup ? `Same number as ${dup.file}, received ${dup.received}` : 'No earlier invoice with this number' });

    const lines = (e.lines || []).map(l => {
      const pl = matchLine(po, l);
      const key = e.po + '|' + (pl && pl.sku);
      const delivered = pl ? (DELIV[e.po][pl.sku] || 0) : 0;
      const prev = ledger[key] || 0;
      const avail = delivered - prev;
      const diff = pl ? (l.price - pl.price) / pl.price * 100 : 0;
      return { ...l, pl, key, delivered, prev, avail, diff, priceOk: !!pl && Math.abs(diff) <= s.tol + 1e-9, qtyOk: !!pl && l.qty <= avail };
    });
    if (po) {
      const missing = lines.filter(l => !l.pl), bp = lines.filter(l => l.pl && !l.priceOk), bq = lines.filter(l => l.pl && !l.qtyOk);
      checks.push({ label: 'Every line is on the PO', no: 'item not on the PO', ok: !missing.length, d: missing.length ? missing.map(l => l.desc).join(', ') + ' not ordered' : `${lines.length} of ${lines.length} lines found` });
      checks.push({ label: `Prices within ${s.tol}% of the PO`, no: 'price differs from PO', ok: !bp.length, d: bp.length ? bp.map(l => `${l.desc}: ${gbp(l.price)} vs ${gbp(l.pl.price)} (${l.diff > 0 ? '+' : ''}${l.diff.toFixed(1)}%)`).join('; ') : 'All prices agree' });
      checks.push({ label: 'Not billed for more than delivered', no: 'billed for more than delivered', ok: !bq.length, d: bq.length ? bq.map(l => `${l.desc}: billed ${l.qty}, ${l.prev ? `only ${l.avail} left unbilled` : `${l.delivered} delivered`}`).join('; ') : 'Quantities match goods received' });
    }
    const sum = r2(lines.reduce((a, l) => a + l.qty * l.price, 0));
    const ar = Math.abs(sum - e.net) < .02 && Math.abs(r2(e.net * e.vatRate / 100) - e.vat) < .02 && Math.abs(e.net + e.vat - e.total) < .02;
    checks.push({ label: 'Totals add up', no: 'totals do not add up', ok: ar, d: ar ? `${gbp(e.net)} + ${gbp(e.vat)} VAT = ${gbp(e.total)}` : `Lines ${gbp(sum)}, net ${gbp(e.net)} + ${gbp(e.vat)} VAT = ${gbp(r2(e.net + e.vat))}, total read as ${gbp(e.total)}` });
    checks.push({ label: 'VAT rate is a UK rate', no: 'unexpected VAT rate', ok: [0, 5, 20].includes(e.vatRate), d: `${e.vatRate}%` });
    const low = Object.entries(conf).filter(([, v]) => v * 100 < s.conf);
    checks.push({ label: `Every field read with ${s.conf}%+ confidence`, no: 'parts of the page hard to read', ok: !low.length, d: low.length ? low.map(([k, v]) => `${FIELD[k]} ${Math.round(v * 100)}%`).join(', ') : 'All fields clear' });

    const auto = checks.every(c => c.ok) ? 'approved' : 'review';
    const dec = decisions[inv.id];
    const final = dec?.a === 'approve' ? 'manual' : dec?.a === 'reject' ? 'rejected' : (auto === 'approved' && (Object.keys(ed).length || inv.manual) ? 'fixed' : auto);
    const cand = !e.po ? (Object.entries(POS).find(([, p]) => p.supplier === e.supplier && Math.abs(p.lines.reduce((a, l) => a + l.qty * l.price, 0) - e.net) < 1) || [])[0] || null : null;
    out[inv.id] = { e, conf, checks, lines, auto, final, dec, cand, po, problems: checks.filter(c => !c.ok).map(c => c.no) };

    if (stage[inv.id] === 'done' && final !== 'rejected') {
      seen.push(e);
      if (['approved', 'manual', 'fixed'].includes(final) && po) lines.forEach(l => { if (l.pl) ledger[l.key] = (ledger[l.key] || 0) + l.qty; });
    }
  }
  return out;
}
