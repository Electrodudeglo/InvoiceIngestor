// The strip across the top: how many invoices are at each stage.
export default function Pipeline({ desk }) {
  const { invs, stage, R, settings, stats } = desk;
  const by = s => invs.filter(i => i.source === s).length;
  const read = invs.filter(i => ['matching', 'done'].includes(stage[i.id]));
  const hard = read.filter(i => Object.values(R[i.id].conf).some(v => v * 100 < settings.conf)).length;
  const sources = [['mailbox', by('email')], ['post', by('scan')], ['portal', by('portal')], ['upload', by('upload')]]
    .filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(' · ');

  return (
    <div className="pipe">
      <div className="stage">
        <div className="lbl">Received</div><div className="num">{invs.length}</div><div className="sub">{sources}</div>
      </div>
      <div className="arrow" aria-hidden="true">›</div>
      <div className="stage">
        <div className="lbl">Read by AI</div><div className="num">{read.length}</div><div className="sub">{hard ? `${hard} with hard-to-read fields` : 'all fields clear'}</div>
      </div>
      <div className="arrow" aria-hidden="true">›</div>
      <div className="stage">
        <div className="lbl">Matched to PO and delivery</div><div className="num">{stats.done.length}</div><div className="sub">three-way match, rules only</div>
      </div>
      <div className="arrow" aria-hidden="true">›</div>
      <div className="outcomes">
        <div className="out ok">
          <div className="lbl">Posted untouched</div><div className="num">{stats.straight.length}</div><div className="sub">{stats.straight.length * 6} min typing saved</div>
        </div>
        <div className="out warn">
          <div className="lbl">Needs a person</div><div className="num">{stats.waiting.length}</div><div className="sub">each with a reason</div>
        </div>
      </div>
    </div>
  );
}
