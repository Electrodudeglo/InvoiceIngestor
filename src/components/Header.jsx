// Title, controls and headline figures.
export default function Header({ desk }) {
  const { mode, setMode, arrive, upload, reset, stats, invs, ai } = desk;
  const { done, straight, waiting, hasInbox } = stats;
  return (
    <header className="band">
      <div className="wrap">
        <h1>Fernhallow invoice desk</h1>
        <p>Invoices are read, checked against the purchase order and what was delivered, and posted if clean. Only exceptions reach the finance team.</p>
        <div className="bar">
          <button className="pri" disabled={!!mode || !hasInbox} onClick={() => setMode('all')}>Process inbox</button>
          <button className="sec" disabled={!!mode || !hasInbox} onClick={() => setMode('one')}>Process next one</button>
          <label className="btn sec">Upload invoice
            <input type="file" multiple accept=".pdf,image/png,image/jpeg,image/webp" className="vh"
              onChange={e => { upload(e.target.files); e.target.value = ''; }} />
          </label>
          <button className="sec" onClick={arrive}>Simulate an arrival</button>
          <button className="sec" onClick={reset}>Reset</button>
          <span className={'aistat ' + (ai.openai ? 'on' : 'off')}>
            {!ai.checked ? 'Checking AI…' : ai.openai ? `AI reading on · ${ai.model}` : ai.offline ? 'Server not running: uploads cannot be read' : 'No OpenAI key: uploads cannot be read'}
          </span>
        </div>
        <div className="kpis">
          <div className="kpi"><b>{done.length}/{invs.length}</b><span>Invoices processed</span></div>
          <div className="kpi"><b>{done.length ? Math.round(straight.length / done.length * 100) : 0}%</b><span>Straight through, untouched</span></div>
          <div className="kpi"><b>{waiting.length}</b><span>Waiting for a person</span></div>
          <div className="kpi"><b>{straight.length * 6} min</b><span>Typing saved (est. 6 min each)</span></div>
        </div>
      </div>
    </header>
  );
}
