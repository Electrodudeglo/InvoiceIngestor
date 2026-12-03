import { POS, ADDR, gbp, r2 } from '../data.js';

// The document preview. Uploaded files show the real file; sample invoices are drawn.
export default function Paper({ inv, stage, hover }) {
  if (inv.source === 'upload') {
    return (
      <div className="paper real">
        {stage === 'reading' && <div className="scanline" />}
        {inv.mime === 'application/pdf'
          ? <iframe src={inv.fileUrl} title={inv.file} />
          : <img src={inv.fileUrl} alt={`Uploaded invoice ${inv.file}`} />}
      </div>
    );
  }
  const p = { ...inv, ...(inv.printed || {}) };
  const site = inv.po ? POS[inv.po].site : 'Head office';
  const H = k => (hover === k ? 'hl' : '');
  return (
    <div className={'paper' + (inv.source === 'scan' ? ' scan' : '') + (inv.faded ? ' faded' : '')}>
      {stage === 'reading' && <div className="scanline" />}
      <div className="ph">
        <div><b className={'big ' + H('supplier')}>{inv.supplier}</b><div>{ADDR[inv.supplier]}</div></div>
        <div className="tt">INVOICE</div>
      </div>
      <div className="meta">
        <div>Bill to<br /><b>Fernhallow Garden Centres</b><br />Accounts, {site}</div>
        <div style={{ textAlign: 'right' }}>
          <span className={H('invNo')}>No. {inv.invNo}</span><br />
          <span className={H('date')}>{inv.date}</span><br />
          <span className={H('po')}>{inv.po ? 'Your order ' + inv.po : 'Your ref: phone order'}</span>
        </div>
      </div>
      <table>
        <thead><tr><th>Item</th><th className="n">Qty</th><th className="n">Price</th><th className="n">Amount</th></tr></thead>
        <tbody>{inv.lines.map(l => (
          <tr key={l.sku}><td>{l.desc}</td><td className="n">{l.qty}</td><td className="n">{gbp(l.price)}</td><td className="n">{gbp(r2(l.qty * l.price))}</td></tr>
        ))}</tbody>
      </table>
      <table style={{ width: '60%', marginLeft: 'auto', marginTop: 8 }}><tbody>
        <tr><td>Net</td><td className={'n ' + H('net')}>{gbp(p.net)}</td></tr>
        <tr><td>VAT {inv.vatRate}%</td><td className={'n ' + H('vat')}>{gbp(p.vat)}</td></tr>
        <tr><td><b>Total due</b></td><td className={'n ' + H('total')}><b>{gbp(p.total)}</b></td></tr>
      </tbody></table>
    </div>
  );
}
