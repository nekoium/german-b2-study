import { useEffect, useState } from 'react';
import type { Data } from '../types.ts';
import { effectiveMastered, validGaps } from '../engine/scheduler.ts';
import { request } from '../api.ts';
import FormCPanel from './FormCPanel.tsx';
import Icon from './Icon.tsx';
export default function Home({data,open,refresh}: {data:Data;open:(deck:'A'|'B')=>void;refresh:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  useEffect(() => { void refresh(); },[]);
  const gaps=validGaps(data.gaps,data.vocab,[...new Set(data.templates.map(t => t.rule_id))]);
  const unresolved=gaps.filter(g => !g.resolved);
  const mastered=data.vocab.filter(v => effectiveMastered(v.id,data.state,gaps));
  async function finishDay() {
    setBusy(true);
    try { await request('day/advance',{}); await refresh(); } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    <header className="page-header"><div className="document-icon"><Icon name="book" size={38}/></div><h1>My study plan</h1><p className="page-description">A little German, every day.</p></header>
    <dl className="properties">
      <div><dt>Study day</dt><dd>Day {data.state.day}<span className="muted"> / 14</span></dd></div>
      <div><dt>Grammar checkpoint</dt><dd><span className="badge">{data.state.current_node}</span></dd></div>
      <div><dt>Vocabulary</dt><dd>{mastered.length}<span className="muted"> / {data.vocab.length} words mastered</span></dd></div>
      <div><dt>To revisit</dt><dd>{unresolved.length ? <>{unresolved.filter(g => g.type==='vocab').length} vocabulary<span className="muted"> · </span>{unresolved.filter(g => g.type==='grammar').length} grammar</> : 'No open gaps'}</dd></div>
    </dl>
    {data.gaps.length>gaps.length && <p className="muted small">{data.gaps.length-gaps.length} unrecognized gap records excluded from practice.</p>}
    <section className="daily-practice" aria-labelledby="practice-title">
      <h2 id="practice-title">Daily practice</h2>
      <nav className="entries" aria-label="Daily drills">
        <button className="practice-entry" onClick={() => open('A')}><Icon name="cards" size={22}/><span className="entry-content"><span className="entry-title">Deck A <span className="muted">/ Vocabulary</span></span><span className="entry-description">Recall words. Fill in the missing pieces.</span></span><Icon name="arrow"/></button>
        <button className="practice-entry" onClick={() => open('B')}><Icon name="grammar" size={22}/><span className="entry-content"><span className="entry-title">Deck B <span className="muted">/ Grammar</span></span><span className="entry-description">Work with sentence forms and build your own.</span></span><Icon name="arrow"/></button>
      </nav>
    </section>
    <FormCPanel data={data} gaps={unresolved} mastered={mastered} />
    {error && <p role="alert" className="error">{error}</p>}
    <footer className="day-footer"><span className="muted small">{data.state.day>=14 ? 'You’ve reached the final study day.' : 'Done with today’s practice?'}</span><button disabled={busy || data.state.day>=14} onClick={() => void finishDay()}>{busy ? 'Finishing…' : 'Finish day'}<Icon name="check" size={15}/></button></footer>
  </>;
}
