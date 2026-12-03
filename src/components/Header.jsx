// Title, date and the main actions.
const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Header({ desk }) {
  const { mode, setMode, arrive, setUploadOpen, reset, stats } = desk;
  return (
    <div className="top">
      <div>
        <h1>Supplier invoices today</h1>
        <p className="muted">{today} · all nine centres and cafes</p>
      </div>
      <div className="bar">
        <span className="aistat off" title="No AI service or database is connected">Demo: runs in your browser</span>
        <button className="sec" onClick={reset}>Reset</button>
        <button className="sec" onClick={arrive}>Simulate an arrival</button>
        <button className="sec" onClick={() => setUploadOpen(true)}>Upload invoice</button>
        <button className="pri" disabled={!!mode || !stats.hasInbox} onClick={() => setMode('all')}>Process inbox</button>
      </div>
    </div>
  );
}
