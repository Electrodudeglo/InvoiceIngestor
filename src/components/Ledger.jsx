import { Fragment, useState } from 'react';
import { POS, SRC, gbp } from '../data.js';

const TABS = [
  { k: 'all', h: 'All' },
  { k: 'review', h: 'Needs a person' },
  { k: 'posted', h: 'Posted' },
  { k: 'cafe', h: 'Cafes only' },
];

function status(st, r, inv) {
  if (st === 'done' && inv?.manual && r.final === 'fixed') return ['Typed in, posted', 'c-ok'];
  if (st === 'inbox') return ['Waiting', ''];
  if (st === 'reading') return ['Reading…', 'pulse'];
  if (st === 'matching') return ['Matching…', 'pulse'];
  return {
    approved: ['Posted', 'c-ok'], fixed: ['Fixed, posted', 'c-ok'], manual: ['Approved by you', 'c-ok'],
    rejected: ['Rejected', 'c-bad'], review: [r.dec?.a === 'query' ? 'Query sent' : 'Review', 'c-warn'],
  }[r.final];
}

// One table of every invoice. A selected exception opens in place with quick actions.
export default function Ledger({ desk }) {
  const { invs, stage, R, sel, setSel, decide, upload } = desk;
  const [tab, setTab] = useState('all');
  const [drag, setDrag] = useState(false);

  const isPosted = i => stage[i.id] === 'done' && ['approved', 'fixed', 'manual'].includes(R[i.id].final);
  const isReview = i => stage[i.id] === 'done' && R[i.id].final === 'review';
  const filt = {
    all: () => true, review: isReview, posted: isPosted,
    cafe: i => { const po = R[i.id].po || (i.po && POS[i.po]); return po?.cc === 'Cafe'; },
  };
  const count = k => invs.filter(filt[k]).length;
  const rows = invs.filter(filt[tab]).slice().reverse(); // newest first

  const open = id => { setSel(id); setTimeout(() => document.getElementById('detail')?.scrollIntoView({ behavior: 'smooth' }), 50); };

  return (
    <>
      <div className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.k} role="tab" aria-selected={tab === t.k} className={'tab' + (tab === t.k ? ' on' : '')} onClick={() => setTab(t.k)}>
            {t.h} {count(t.k)}
          </button>
        ))}
      </div>
      <div className={'ledger' + (drag ? ' drop' : '')}
        onDragOver={e => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
        <table>
          <thead><tr><th>Received</th><th>Supplier</th><th>Invoice</th><th>PO</th><th>Site</th><th className="n">Total</th><th>Source</th><th>Status</th><th>Why</th></tr></thead>
          <tbody>
            {rows.map(i => {
              const r = R[i.id], st = stage[i.id], [lbl, cls] = status(st, r, i);
              const site = r.po ? `${r.po.site}${r.po.cc === 'Cafe' ? ' cafe' : ''}` : '—';
              const why = st !== 'done' ? '' : i.error ? 'AI could not read it' : r.final === 'review' || r.final === 'rejected' ? r.problems.join(', ') : r.final === 'approved' ? 'Clean' : i.manual && r.final === 'fixed' ? 'AI could not read it; typed in by hand and checked' : 'Resolved by reviewer';
              const openRow = sel === i.id && st === 'done' && r.final === 'review';
              return (
                <Fragment key={i.id}>
                  <tr className={'row' + (sel === i.id ? ' sel' : '')} onClick={() => setSel(i.id)}>
                    <td>{i.received}</td>
                    <td><button className="linkish" onClick={e => { e.stopPropagation(); open(i.id); }}>{i.supplier}</button></td>
                    <td>{i.invNo}</td>
                    <td className={!r.e.po && st === 'done' ? 'warnt' : ''}>{r.e.po || (st === 'done' ? 'missing' : '—')}</td>
                    <td>{site}</td>
                    <td className="n">{i.pending ? '—' : gbp(r.e.total)}</td>
                    <td className="muted">{SRC[i.source]}</td>
                    <td><span className={'chip ' + cls}>{lbl}</span></td>
                    <td className="why">{why}</td>
                  </tr>
                  {openRow && (
                    <tr className="expand"><td colSpan="9">
                      <div className="expin">
                        <div className="facts">
                          {r.checks.filter(c => !c.ok).map((c, k) => <div key={k}><b>{c.label}:</b> {c.d}</div>)}
                        </div>
                        <div className="actions">
                          {r.cand && <button className="okb" onClick={() => desk.edit(i.id, { po: r.cand }, `${i.invNo}: linked to ${r.cand}. Re-checked.`)}>Link {r.cand}</button>}
                          {i.error && (i.blob || i.dbId) && <button className="okb" onClick={() => desk.retry(i.id)}>Read again</button>}
                          {i.error && <button className="okb" onClick={() => { desk.setManualOpen(i.id); open(i.id); }}>Enter by hand</button>}
                          {!i.error && <button className="okb" onClick={() => decide(i.id, 'approve', `${i.invNo} approved by reviewer despite: ${r.problems.join(', ')}.`)}>Approve</button>}
                          <button className="badb" onClick={() => decide(i.id, 'reject', `${i.invNo} rejected by reviewer.`)}>Reject</button>
                          <button className="ghost" onClick={() => open(i.id)}>Open invoice</button>
                        </div>
                      </div>
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
            {!rows.length && <tr><td colSpan="9" className="empty">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="note">Drop PDFs or photos of invoices anywhere on the table to upload them. Sample invoices are pre-read; uploads are read for real by OpenAI on the server.</p>
    </>
  );
}
