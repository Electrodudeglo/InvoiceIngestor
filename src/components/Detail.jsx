import { useState } from 'react';
import Paper from './Paper.jsx';
import ManualEntry from './ManualEntry.jsx';
import { SRC, FIELD, gbp, r2 } from '../data.js';

// One invoice: the document, what was read, the three-way match, checks and actions.
export default function Detail({ desk }) {
  const { invs, R, stage, sel, settings, edits, decide, undo, edit, retry, enterManually, manualOpen, setManualOpen } = desk;
  const [hover, setHover] = useState(null);
  const inv = invs.find(i => i.id === sel);
  if (!inv) return <p className="muted">Pick an invoice to see how it was handled.</p>;
  const r = R[inv.id], st = stage[inv.id];
  const fixTotal = r2(r.e.net + r.e.vat);

  return (
    <div className="detail">
      <div>
        <h2>{inv.file}</h2>
        <p className="muted">{SRC[inv.source]} · received {inv.received}{inv.storagePath ? <><br />Stored in Supabase: <code>invoices/{inv.storagePath}</code></> : null}</p>
        <Paper inv={inv} stage={st} hover={hover} />
      </div>
      {manualOpen === inv.id ? (
        <ManualEntry key={inv.id} inv={inv} r={r} onSave={data => enterManually(inv.id, data)} onCancel={() => setManualOpen(null)} />
      ) : (
      <div>
        {inv.manual && st === 'done' && <div className="verdict plain">Typed in by hand by a reviewer, then checked like any other invoice.</div>}
        {st === 'inbox' && <div className="verdict plain">Waiting in the inbox. Press "Process inbox" to watch it go through.</div>}
        {st === 'reading' && <div className="verdict c-warn pulse">{inv.source === 'upload' ? `Sending the document to ${desk.ai.model || 'OpenAI'} and reading it into fields…` : 'Reading the document into fields…'}</div>}

        {st === 'done' && inv.error && (
          <div className="verdict c-bad">
            The AI could not read this document: {inv.error}
            <div className="actions">
              {(inv.blob || inv.dbId) && <button className="okb" onClick={() => retry(inv.id)}>Try reading again</button>}
              <button className="okb" onClick={() => setManualOpen(inv.id)}>Enter by hand</button>
              <button className="badb" onClick={() => decide(inv.id, 'reject', `${inv.file} rejected by reviewer (unreadable).`)}>Reject</button>
            </div>
          </div>
        )}
        {(st === 'matching' || st === 'done') && !inv.error && (
          <div>
            <h4>What was read{inv.source === 'upload' ? ' by the AI' : ''}</h4>
            <table className="t">
              <thead><tr><th>Field</th><th>Value</th><th>Confidence</th></tr></thead>
              <tbody>{Object.keys(FIELD).map(k => {
                const v = r.conf[k] ?? 0;
                const val = ['net', 'vat', 'total'].includes(k) ? gbp(r.e[k]) : (r.e[k] || 'Not found');
                return (
                  <tr key={k} onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
                    <td>{FIELD[k]}{edits[inv.id]?.[k] != null ? ' (corrected)' : ''}</td>
                    <td>{val}{k === 'supplier' && inv.supplierRaw && inv.supplierRaw !== r.e.supplier ? <small className="muted"> read as “{inv.supplierRaw}”</small> : null}</td>
                    <td><span className="conf"><i className={v * 100 < settings.conf ? 'lo' : ''} style={{ width: v * 100 + '%' }} /></span>{Math.round(v * 100)}%</td>
                  </tr>
                );
              })}</tbody>
            </table>
            {inv.source !== 'upload' && <p className="note">Hover a field to see where it sits on the page.</p>}
          </div>
        )}
        {st === 'matching' && <div className="verdict c-warn pulse">Checking against the purchase order and delivery note…</div>}

        {st === 'done' && (
          <div>
            {r.lines.length > 0 && <>
              <h4>Three-way match: invoice, order, delivery</h4>
              <table className="t stack">
                <thead><tr><th>Item</th><th className="n">Invoiced</th><th className="n">Ordered</th><th className="n">Delivered</th><th>Result</th></tr></thead>
                <tbody>{r.lines.map((l, i) => (
                  <tr key={i}>
                    <td data-l="Item">{l.desc}</td>
                    <td className="n" data-l="Invoiced">{l.qty} × {gbp(l.price)}</td>
                    <td className="n" data-l="Ordered">{l.pl ? `${l.pl.qty} × ${gbp(l.pl.price)}` : '—'}</td>
                    <td className="n" data-l="Delivered">{l.pl ? l.delivered : '—'}</td>
                    <td data-l="Result">{!l.pl ? <span className="chip c-warn">Not on PO</span> : <>
                      {!l.priceOk && <span className="chip c-bad">Price</span>}
                      {!l.qtyOk && <span className="chip c-bad">Qty</span>}
                      {l.priceOk && l.qtyOk && <span className="chip c-ok">Match</span>}
                    </>}</td>
                  </tr>
                ))}</tbody>
              </table>
            </>}
            <h4>Checks</h4>
            <ul className="checks">{r.checks.map((c, i) => (
              <li key={i}><span className={'ic ' + (c.ok ? 'y' : 'n')}>{c.ok ? '✓' : '✗'}</span><div>{c.label}<small>{c.d}</small></div></li>
            ))}</ul>

            {r.final === 'approved' && <div className="verdict c-ok">Clean. Posted to the accounts system automatically. Nobody typed this invoice.</div>}
            {r.final === 'fixed' && <div className="verdict c-ok">Corrected by a reviewer, re-checked and now clean. Posted to accounts.</div>}
            {r.final === 'manual' && <div className="verdict c-ok">Approved by a reviewer and posted. <button className="ghost" onClick={() => undo(inv.id)}>Undo</button></div>}
            {r.final === 'rejected' && <div className="verdict c-bad">Rejected. Not posted. <button className="ghost" onClick={() => undo(inv.id)}>Undo</button></div>}
            {r.final === 'review' && !inv.error && (
              <div className="verdict c-warn">
                Needs a person: {r.problems.join('; ')}.{r.dec?.a === 'query' ? ' A query has been sent to the supplier.' : ''}
                <div className="actions">
                  {r.cand && <button className="okb" onClick={() => edit(inv.id, { po: r.cand }, `${inv.invNo}: linked to ${r.cand} (same supplier and amount). Re-checked.`)}>Link to {r.cand}</button>}
                  {!inv.error && Math.abs(r.e.net + r.e.vat - r.e.total) >= .02 && <button className="okb" onClick={() => edit(inv.id, { total: fixTotal }, `${inv.invNo}: total corrected to ${gbp(fixTotal)} by reviewer. Re-checked.`)}>Correct total to {gbp(fixTotal)}</button>}
                  {!inv.error && <button className="ghost" onClick={() => setManualOpen(inv.id)}>Correct fields by hand</button>}
                  {!inv.error && <button className="okb" onClick={() => decide(inv.id, 'approve', `${inv.invNo} approved by reviewer despite: ${r.problems.join(', ')}.`)}>Approve anyway</button>}
                  <button className="badb" onClick={() => decide(inv.id, 'reject', `${inv.invNo} rejected by reviewer.`)}>Reject</button>
                  <button className="ghost" disabled={r.dec?.a === 'query'} onClick={() => decide(inv.id, 'query', `Query emailed to ${inv.supplier} about ${inv.invNo}.`)}>Ask the supplier</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
