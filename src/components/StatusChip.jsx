// Small label showing where an invoice is in the flow.
export default function StatusChip({ st, r, inv }) {
  if (st === 'inbox') return <span className="chip">Waiting</span>;
  if (st === 'reading') return <span className="chip pulse">{inv?.source === 'upload' ? 'Reading with AI…' : 'Reading…'}</span>;
  if (st === 'matching') return <span className="chip pulse">Matching…</span>;
  const f = r.final;
  if (f === 'approved') return <span className="chip c-ok">Straight through</span>;
  if (f === 'manual') return <span className="chip c-ok">Approved by you</span>;
  if (f === 'fixed') return <span className="chip c-ok">Fixed and posted</span>;
  if (f === 'rejected') return <span className="chip c-bad">Rejected</span>;
  const n = r.problems.length;
  return <span className="chip c-warn">{r.dec?.a === 'query' ? 'Query sent' : `${n} issue${n > 1 ? 's' : ''}`}</span>;
}
