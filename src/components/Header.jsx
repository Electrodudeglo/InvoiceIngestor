// Title, date and the main actions.
const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Header({ desk }) {
  const { mode, setMode, arrive, upload, reset, stats, ai } = desk;
  return (
    <div className="top">
      <div>
        <h1>Supplier invoices today</h1>
        <p className="muted">{today} · all nine centres and cafes</p>
      </div>
      <div className="bar">
        <span className={'aistat ' + (ai.openai ? 'on' : 'off')}>
          {!ai.checked ? 'Checking AI…' : ai.openai ? `AI reading on · ${ai.model}` : ai.offline ? 'Server not running' : 'No OpenAI key set'}
        </span>
        {ai.checked && !ai.offline && <span className={'aistat ' + (ai.supabase ? 'on' : 'off')}>{ai.supabase ? 'Saving to Supabase' : 'No database: nothing is saved'}</span>}
        <button className="sec" onClick={reset}>Reset</button>
        <button className="sec" onClick={arrive}>Simulate an arrival</button>
        <label className="btn sec">Upload invoice
          <input type="file" multiple accept=".pdf,image/png,image/jpeg,image/webp" className="vh"
            onChange={e => { upload(e.target.files); e.target.value = ''; }} />
        </label>
        <button className="pri" disabled={!!mode || !stats.hasInbox} onClick={() => setMode('all')}>Process inbox</button>
      </div>
    </div>
  );
}
