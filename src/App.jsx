import { useDesk } from './useDesk.js';
import Header from './components/Header.jsx';
import Pipeline from './components/Pipeline.jsx';
import Ledger from './components/Ledger.jsx';
import Detail from './components/Detail.jsx';
import Controls from './components/Controls.jsx';
import UploadDialog from './components/UploadDialog.jsx';

// Layout B: pipeline strip, one ledger table, then the selected invoice in full.
export default function App() {
  const desk = useDesk();
  return (
    <>
      <section className="band"><div className="wrap stackgap">
        <Header desk={desk} />
        <Pipeline desk={desk} />
        <Ledger desk={desk} />
      </div></section>
      <section id="detail" className="band soft"><div className="wrap"><Detail desk={desk} /></div></section>
      <section className="band"><div className="wrap"><Controls desk={desk} /></div></section>
      <UploadDialog desk={desk} />
    </>
  );
}
