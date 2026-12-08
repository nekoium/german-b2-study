import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { drainSaves, hasPendingSaves, loadData, loadLive, retrySaves, save, saveFailed, subscribeSave } from './api.ts';
import type { Data } from './types.ts';
import { pickBatch } from './engine/queue.ts';
import Home from './components/Home.tsx';
import DeckA from './components/DeckA.tsx';
import DeckB from './components/DeckB.tsx';
import Icon from './components/Icon.tsx';
import { discardSession, reloadStudy, setActive, setStudyPhase, study, studyActive, studyNotice, studyOwned } from './studyStorage.ts';
import { startStudyAccess, type StudyAccess } from './studyAccess.ts';

type View = 'home'|'A'|'B';
export default function App() {
  const [view,setView]=useState<View>('home');
  const [sidebar,setSidebar]=useState(false);
  const [data,setData]=useState<Data|null>(null), [error,setError]=useState('');
  const sessionStarted=useRef(0);
  const pageHeading=useRef<HTMLElement>(null);
  const failed=useSyncExternalStore(subscribeSave,saveFailed);
  const [access,setAccess]=useState<StudyAccess>('checking'), [accessError,setAccessError]=useState('');
  const [lockAttempt,setLockAttempt]=useState({id:0,takeover:false});
  const generation=useRef(0);
  async function openStudy() {
    const current=generation.current;
    const active=()=>studyActive() && generation.current===current;
    try {
      setError('');
      await retrySaves();
      if (!active()) return;
      if (hasPendingSaves()) throw Error('Saved reviews are waiting to sync. Retry before resuming study.');
      const loaded=await loadData();
      if (!active()) return;
      setData(loaded); setView(study.active); sessionStarted.current=Date.now();
    } catch (e) { if (active()) setError((e as Error).message); }
  }
  useEffect(() => {
    let disposed=false;
    const stop=startStudyAccess({
      takeover:lockAttempt.takeover,
      onState:(state,message)=>{setAccess(state);setAccessError(message ?? '');},
      onAcquire:()=>{
        generation.current++;
        setStudyPhase('active'); reloadStudy(); setData(null); setSidebar(false);
        void openStudy();
      },
      onRelease:async ()=>{
        generation.current++;
        setStudyPhase('draining');
        if (!disposed) { setAccess('moved'); setData(null); setSidebar(false); }
        await drainSaves();
        setStudyPhase('passive');
      }
    });
    return ()=>{disposed=true;stop();};
  },[lockAttempt]);
  async function refresh() {
    const current=generation.current;
    const active=()=>studyActive() && generation.current===current;
    if (!active()) return;
    try { await retrySaves(); if (!active()) return; const live=await loadLive(); if (!active()) return; if (!saveFailed()) setData(old => old ? {...old,...live} : old); setError(''); } catch (e) { if (active()) setError((e as Error).message); }
  }
  useEffect(() => {
    const focus=() => { if (access==='ready' && studyActive()) { void retrySaves(); if (data) void refresh(); } };
    const beforeUnload=(event: BeforeUnloadEvent) => { if (studyOwned() && hasPendingSaves()) { event.preventDefault(); event.returnValue=''; } };
    window.addEventListener('focus',focus);
    window.addEventListener('beforeunload',beforeUnload);
    return () => { window.removeEventListener('focus',focus); window.removeEventListener('beforeunload',beforeUnload); };
  },[access,data]);
  function navigate(next: View) {
    if (!studyActive()) return;
    if (!data || next===view) { setSidebar(false); return; }
    if (view!=='home') save('session',{deck:view,seconds:Math.floor((Date.now()-sessionStarted.current)/1000)});
    if (next==='A' && data.state.batches[data.state.day]===undefined) {
      const ids=pickBatch(data.vocab,data.state);
      data.state.batches[data.state.day]=ids;
      save('batch',{day:data.state.day,ids});
    }
    setActive(next);
    sessionStarted.current=Date.now();
    setView(next); setSidebar(false);
    window.scrollTo({top:0});
  }
  useEffect(() => { if (view==='home') pageHeading.current?.focus(); },[view]);
  function endSession(deck:'A'|'B') { discardSession(deck); navigate('home'); }
  const title=view==='home' ? 'My study plan' : view==='A' ? 'Deck A' : 'Deck B';
  if (access!=='ready') {
    const message=access==='checking' ? 'Opening your notebook…' : access==='moved' ? 'Study moved to another tab. Your progress is saved.' : access==='unsupported' ? 'This browser cannot safely save a study session. Open this address in a current version of Chrome, Edge, Firefox or Safari.' : access==='error' ? accessError : 'Study is open in another tab. Use this tab instead, or close the other tab and try again.';
    return <main><h1>German B2</h1><p role="status">{message}</p>{(access==='blocked' || access==='moved') && <button className="primary" onClick={()=>setLockAttempt(old=>({id:old.id+1,takeover:true}))}>{access==='moved' ? 'Resume in this tab' : 'Use this tab instead'}</button>}{access==='blocked' || access==='error' ? <> <button onClick={()=>setLockAttempt(old=>({id:old.id+1,takeover:false}))}>Try again</button></> : null}</main>;
  }
  return <div className={`workspace${sidebar ? ' nav-open' : ''}`}>
    <a className="skip-link" href="#study-content">Skip to study content</a>
    <aside className="sidebar" id="workspace-navigation" aria-label="Study workspace">
      <div className="workspace-name"><Icon name="book" size={22}/><strong>German B2</strong><button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setSidebar(false)}><Icon name="close"/></button></div>
      <p className="workspace-description">Your study notebook</p>
      <nav aria-label="Study pages">
        <p className="nav-label">Workspace</p>
        <button className="nav-item" aria-current={view==='home' ? 'page' : undefined} onClick={() => navigate('home')}><Icon name="home"/>My study plan</button>
        <p className="nav-label">Practice</p>
        <button className="nav-item" aria-current={view==='A' ? 'page' : undefined} onClick={() => navigate('A')}><Icon name="cards"/>Deck A<span className="nav-detail">Vocabulary</span></button>
        <button className="nav-item" aria-current={view==='B' ? 'page' : undefined} onClick={() => navigate('B')}><Icon name="grammar"/>Deck B<span className="nav-detail">Grammar</span></button>
      </nav>
      <div className="sidebar-footer"><span className="status-dot"/>Local workspace<span className="sidebar-day">{data ? `Day ${data.state.day} of 14` : 'German B2 practice'}</span></div>
    </aside>
    <div className="workspace-body">
      <div className="topbar"><button className="icon-button mobile-menu" aria-label="Toggle navigation" aria-controls="workspace-navigation" aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}><Icon name="menu"/></button><span className="breadcrumb">German B2</span><Icon name="chevron" size={12}/><span>{title}</span>{data && <span className="topbar-day">Day {data.state.day} of 14</span>}</div>
      <main id="study-content" ref={pageHeading} tabIndex={-1}>
        {studyNotice() && <p className="muted" role="status">{studyNotice()}</p>}
        {failed && <div className="error" role="alert">Your latest changes haven’t saved. <button onClick={() => void retrySaves()}>Retry save</button></div>}
        {error && <div className="error" role="alert">{error}{!data && <button onClick={() => void openStudy()}>Try again</button>}</div>}
        {!data ? <section aria-busy={!error}><h1>My study plan</h1><p className="muted" role="status">{error ? 'Your notebook could not be loaded.' : 'Opening your notebook…'}</p></section> : view==='home' ? <Home data={data} open={navigate} refresh={refresh} /> : view==='A' ? <DeckA key="A" data={data} end={() => endSession('A')} /> : <DeckB key="B" data={data} end={() => endSession('B')} />}
      </main>
    </div>
  </div>;
}
