import { useState } from 'react';

// Tunable rules, CSV export and the audit trail.
export default function Controls({ desk }) {
  const { settings: s, setSettings, csv, stats, log } = desk;
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(csv).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
  return (
    <>
      <h2>Rules the client can tune</h2>
      <p className="muted">Changing these re-checks every processed invoice instantly.</p>
      <div className="settings">
        <label>Price tolerance against the PO: <b>{s.tol}%</b>
          <input type="range" min="0" max="10" step="0.5" value={s.tol} onChange={e => setSettings({ ...s, tol: +e.target.value })} />
        </label>
        <label>Minimum reading confidence: <b>{s.conf}%</b>
          <input type="range" min="50" max="99" step="1" value={s.conf} onChange={e => setSettings({ ...s, conf: +e.target.value })} />
        </label>
      </div>
      <div className="settings" style={{ marginTop: 24 }}>
        <div>
          <h4>Export for the accounts system · {stats.posted.length} posted</h4>
          <pre>{csv}</pre>
          <button className="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy CSV'}</button>
        </div>
        <div>
          <h4>Audit trail</h4>
          <div className="log">{log.map((x, i) => <div key={i}><time>{x.t}</time>{x.m}</div>)}</div>
        </div>
      </div>
    </>
  );
}
