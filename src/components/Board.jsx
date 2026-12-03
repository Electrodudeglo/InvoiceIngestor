import { useState } from 'react';
import StatusChip from './StatusChip.jsx';
import { SRC, gbp } from '../data.js';

// Current layout: four lanes. Kept as one component so it can be swapped for another design.
export default function Board({ desk }) {
  const { invs, stage, R, sel, setSel, upload } = desk;
  const [drag, setDrag] = useState(false);
  const cols = [
    { k: 'in', h: 'Inbox', hint: 'Mailbox PDFs, scanned post and portal downloads. Drop files here.', f: i => stage[i.id] === 'inbox' },
    { k: 'run', h: 'Reading and matching', hint: 'Fields read from the page, then checked against PO and delivery.', f: i => ['reading', 'matching'].includes(stage[i.id]) },
    { k: 'ok', h: 'Straight through', hint: 'Clean invoices, posted with no one typing them.', f: i => stage[i.id] === 'done' && R[i.id].final === 'approved' },
    { k: 'rev', h: 'Needs a person', hint: 'Only the exceptions, each with its reason.', f: i => stage[i.id] === 'done' && R[i.id].final !== 'approved' },
  ];
  const drop = c => (c.k === 'in' ? {
    onDragOver: e => { e.preventDefault(); setDrag(true); },
    onDragLeave: () => setDrag(false),
    onDrop: e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); },
  } : {});
  return (
    <div className="board">
      {cols.map(c => {
        const items = invs.filter(c.f);
        return (
          <div key={c.k} className={'col' + (c.k === 'in' && drag ? ' drop' : '')} {...drop(c)}>
            <h3>{c.h} · {items.length}</h3>
            <div className="hint">{c.hint}</div>
            {items.map(i => (
              <button key={i.id} className={'card' + (sel === i.id ? ' sel' : '')} onClick={() => setSel(i.id)}>
                <div className="t">{i.supplier}</div>
                <div className="s"><span>{i.invNo}</span><span>{i.pending ? '' : gbp(i.total)}</span></div>
                <span className="chip">{SRC[i.source]}</span>
                <StatusChip st={stage[i.id]} r={R[i.id]} inv={i} />
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
