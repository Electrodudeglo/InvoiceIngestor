import { useDesk } from './useDesk.js';
import Header from './components/Header.jsx';
import Board from './components/Board.jsx';
import Detail from './components/Detail.jsx';
import Controls from './components/Controls.jsx';

export default function App() {
  const desk = useDesk();
  return (
    <>
      <Header desk={desk} />
      <section className="band"><div className="wrap">
        <Board desk={desk} />
        <p className="note">Sample invoices for a fictional client are pre-read. Uploaded PDFs and images are read for real by OpenAI on the server, then go through the same rules. Try the files in the <code>samples</code> folder.</p>
      </div></section>
      <section className="band soft"><div className="wrap"><Detail desk={desk} /></div></section>
      <section className="band"><div className="wrap"><Controls desk={desk} /></div></section>
    </>
  );
}
