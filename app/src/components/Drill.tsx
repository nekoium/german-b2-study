import { useEffect, useRef, useState } from 'react';
import type { Data, State } from '../types.ts';
import { DrillSession, type DrillCard } from '../engine/session.ts';
import { ReviewHistory, reviewHistoryShortcut } from '../engine/reviewHistory.ts';
import { rewardForReview, type Celebration } from '../engine/rewards.ts';
import { attempt } from '../engine/scheduler.ts';
import { exploreBatch, nextNode, type Filter } from '../engine/queue.ts';
import { grade } from '../engine/grade.ts';
import { vocabularySubmission } from '../engine/vocabularyExercise.ts';
import { germanHint } from '../engine/germanHints.ts';
import { hasPendingSaves, request, retrySaves, save } from '../api.ts';
import { saveSession, study } from '../studyStorage.ts';
import Diff from './Diff.tsx';
import Icon from './Icon.tsx';
import ReviewCelebration from './ReviewCelebration.tsx';
import SentenceText from './SentenceText.tsx';
import SessionTimer from './SessionTimer.tsx';
const letters: Record<string,string> = {a:'ä',o:'ö',u:'ü',s:'ß',A:'Ä',O:'Ö',U:'Ü',S:'ß'};
export default function Drill({data,deck,end}: {data:Data;deck:'A'|'B';end:()=>void}) {
  const session=useRef<DrillSession|null>(null), incompatible=useRef(false);
  if (!session.current) {
    const stored=study.sessions[deck];
    session.current=DrillSession.restore(data,deck,stored);
    incompatible.current=!!stored && !session.current;
    session.current ??=new DrillSession(data,deck);
  }
  const history=useRef(new ReviewHistory()), editing=useRef(false);
  const [card,setCard]=useState<DrillCard|null>(() => session.current!.current());
  const [input,setInput]=useState<string[]>(() => card?.expected.map(()=>'') ?? []);
  const [result,setResult]=useState<boolean|null>(null), [copied,setCopied]=useState('');
  const [exploring,setExploring]=useState(false), [busy,setBusy]=useState(false);
  const mounted=useRef(true), exploringRequest=useRef(false);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const [hintStage,setHintStage]=useState(0), [storageError,setStorageError]=useState('');
  const [celebration,setCelebration]=useState<{value:Celebration;id:number}|null>(null);
  const hintUsed=useRef(false),rewardPreview=useRef<ReturnType<typeof rewardForReview>|null>(null),celebrationId=useRef(0);
  const [filter,setFilter]=useState<Filter>(session.current.filter);
  const fields=useRef<(HTMLInputElement|null)[]>([]), active=useRef(0), shownAt=useRef(Date.now()), submittedAt=useRef(0);
  useEffect(() => {
    try { saveSession(deck,session.current!.snapshot()); setStorageError(''); }
    catch { setStorageError('This session could not be saved in your browser. Keep this tab open until storage is available.'); }
  },[card,filter]);
  useEffect(() => {
    if (result===null) fields.current[0]?.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  },[card,result]);
  function show(next: DrillCard|null) {
    editing.current=false;hintUsed.current=false;rewardPreview.current=null;setCelebration(null);
    setCard(next); setInput(next?.expected.map(()=>'') ?? []); setResult(null); setCopied(''); setHintStage(0); shownAt.current=Date.now(); fields.current=[];
  }
  function rate(pass: boolean, overridden=false) {
    if (!card || result===null) return;
    const complete=attempt(session.current!.streaks[card.id]??0,pass,card.practice,session.current!.recallTarget(card)).complete;
    const preview=rewardPreview.current;
    const reward=pass===result&&!overridden&&preview?preview:rewardForReview(session.current!.rewards,{key:card.key,pass,overridden,hinted:hintUsed.current,complete,firstEncounter:session.current!.firstEncounter(card)});
    const {review,next}=history.current.rate(session.current!,card,pass,overridden,input,submittedAt.current-shownAt.current,reward.state);
    if (reward!==preview) displayReward(reward.celebration);
    save('review',review,{deck,snapshot:session.current!.snapshot()});
    // Checkpoint and outbox are durable before advancing; HTTP remains in the background.
    show(next);
  }
  function moveReview(action:'undo'|'redo') {
    if (busy || (action==='undo' ? !history.current.canUndo : !history.current.canRedo)) return;
    try {
      const moved=history.current.move(session.current!,action);
      session.current=moved.session;
      save('review/history',moved.command,{deck,snapshot:moved.session.snapshot()});
      setCelebration(null);
      setFilter(moved.session.filter);show(moved.session.current());
    } catch (error) { setStorageError((error as Error).message); }
  }
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      const target=event.target instanceof HTMLElement ? event.target : null;
      const nativeEditing=!!target?.closest('textarea, [contenteditable="true"]') || (!!target?.closest('input:not([readonly]):not([disabled])') && (editing.current || (target instanceof HTMLInputElement && target.value.length>0)));
      const action=reviewHistoryShortcut(event,nativeEditing);
      if (!action || (action==='undo' ? !history.current.canUndo : !history.current.canRedo)) return;
      event.preventDefault();moveReview(action);
    };
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  });
  async function copy() {
    if (!card) return;
    try { await navigator.clipboard.writeText(JSON.stringify({cue:card.cues,expected:card.instance?.answer ?? card.expected,user_input:input})); setCopied('Copied'); }
    catch { setCopied('Copy failed'); }
  }
  useEffect(() => {
    if (result===null) return;
    const key=(event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target instanceof Element && event.target.closest('input, textarea, select, button, summary'))) return;
      if (event.key==='Enter') { event.preventDefault(); rate(result); }
      else if (event.key==='1') { event.preventDefault(); rate(false); }
      else if (event.key==='2' && result) { event.preventDefault(); rate(true); }
      else if (event.key.toLowerCase()==='o' && !result) { event.preventDefault(); rate(true,true); }
      else if (event.key==='?' && deck==='B') { event.preventDefault(); void copy(); }
    };
    window.addEventListener('keydown',key); return () => window.removeEventListener('keydown',key);
  },[result,card,input]);
  function finish() { mounted.current=false;setExploring(false);end(); }
  async function exploreMore() {
    if (exploringRequest.current) return;
    exploringRequest.current=true;
    setBusy(true);setStorageError('');
    try {
      await retrySaves();
      if (!mounted.current) return;
      if (hasPendingSaves()) throw new Error('Save your pending reviews before exploring. Try again when the connection is available.');
      const node=nextNode(data.templates,data.state.current_node);
      if (deck==='B' && !node) {
        session.current!.startPractice(true);show(session.current!.current());
        if (!session.current!.queue.length) setExploring(false);
        return;
      }
      if (deck==='A' && !exploreBatch(data).length) { setExploring(false); return; }
      const response=await request<{state:State}>(deck==='A' ? 'batch/explore' : 'node/advance',deck==='A' ? {day:data.state.day} : {node});
      if (!mounted.current) return;
      Object.assign(data.state,response.state);
      history.current=new ReviewHistory();setCelebration(null);
      const nextFilter:Filter={mode:'All',node:null};
      const rewards=session.current!.rewards;
      session.current=new DrillSession(data,deck,nextFilter);
      session.current.rewards=rewards;
      setFilter(nextFilter);show(session.current.current());
      if (deck==='A' && !session.current.queue.length) setExploring(false);
    } catch (error) { if (mounted.current) {setStorageError((error as Error).message);setExploring(false);} }
    finally { exploringRequest.current=false;if (mounted.current) setBusy(false); }
  }
  useEffect(() => {
    if (exploring && !card) void exploreMore();
  },[card,exploring,data.state.current_node]);
  function displayReward(value:Celebration|null) {
    setCelebration(value?{value,id:++celebrationId.current}:null);
  }
  function revealHint() {
    if (result!==null || hintUsed.current) return;
    hintUsed.current=true;session.current!.rewards.combo=0;setCelebration(null);
  }
  function gradeAnswer(pass:boolean) {
    history.current.clearRedo();
    const complete=attempt(session.current!.streaks[card!.id]??0,pass,card!.practice,session.current!.recallTarget(card!)).complete;
    const reward=rewardForReview(session.current!.rewards,{key:card!.key,pass,hinted:hintUsed.current,complete,firstEncounter:session.current!.firstEncounter(card!)});
    rewardPreview.current=reward;displayReward(reward.celebration);
    submittedAt.current=Date.now();setResult(pass);
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!card || result!==null) return;
    if (deck==='A') {
      const submission=vocabularySubmission(input,hintStage,card.cloze!,data.vocab.find(item=>item.id===card.id));
      setHintStage(submission.hintStage);
      if (submission.result===null) {revealHint();fields.current[0]?.focus();return;}
      gradeAnswer(submission.result);
    } else gradeAnswer(grade(input,card.expected,card.mode==='B1'?card.prompt:undefined));
  }
  function insert(letter: string) {
    editing.current=true;
    const index=active.current, field=fields.current[index];
    if (!field || result!==null) return;
    const from=field.selectionStart ?? field.value.length, to=field.selectionEnd ?? from;
    setInput(old => old.map((v,i) => i===index ? v.slice(0,from)+letter+v.slice(to) : v));
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(from+letter.length,from+letter.length); });
  }
  function inputField(index: number) {
    return <input key={index} ref={element => {fields.current[index]=element;}} aria-label={`Answer ${index+1}`} placeholder={deck==='A' ? `${Array.from(card?.expected[index] ?? '')[0] ?? ''}…` : undefined} value={input[index] ?? ''} disabled={result!==null} tabIndex={result!==null ? -1 : undefined} autoComplete="off" autoCapitalize="off" spellCheck={false}
      onFocus={() => {active.current=index;}}
      onBlur={()=>{editing.current=false;}}
      onChange={event => {
        editing.current=true;
        const value=event.target.value, cursor=event.target.selectionStart ?? value.length;
        const pair=value.slice(cursor-2,cursor), letter=pair[0]==='"' ? letters[pair[1]] : undefined;
        const next=letter ? value.slice(0,cursor-2)+letter+value.slice(cursor) : value;
        setInput(old => old.map((v,i) => i===index ? next : v));
        if (letter) { const field=event.target; requestAnimationFrame(() => field.setSelectionRange(cursor-1,cursor-1)); }
      }} />;
  }
  const done=!card;
  const recallTarget=card ? session.current.recallTarget(card) : 2;
  const followingNode=nextNode(data.templates,data.state.current_node);
  const canExplore=done && (deck==='B' || exploreBatch(data).length>0);
  return <>
    <header className="page-header drill-header"><div className="document-icon"><Icon name={deck==='A' ? 'cards' : 'grammar'} size={34}/></div><h1>Deck {deck}<span className="heading-detail"> / {deck==='A' ? 'Vocabulary' : 'Grammar'}</span></h1></header>
    {incompatible.current && <p className="muted" role="status">The saved session belongs to a different day or changed study data. A fresh queue is open; saved reviews are retained.</p>}
    {storageError && <p className="error" role="alert">{storageError}</p>}
    <div className="drill-toolbar"><div className="queue-info">{done ? 'Session complete' : <><span>{card.practice ? 'Practice round' : `${session.current.queue.length} ${session.current.queue.length===1 ? 'item' : 'items'} in queue`}</span><span className="queue-streak">{session.current.streaks[card.id] ?? 0} / {recallTarget} {recallTarget===1 ? 'recall' : 'recalls'}</span></>}</div><div className="toolbar-actions"><button className="text-button" disabled={busy || !history.current.canUndo} title="Undo review (Ctrl+Z)" aria-keyshortcuts="Control+Z Meta+Z" onClick={()=>moveReview('undo')}>Undo</button><button className="text-button" disabled={busy || !history.current.canRedo} title="Redo review (Ctrl+Y / Ctrl+Shift+Z)" aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z" onClick={()=>moveReview('redo')}>Redo</button><SessionTimer minutes={deck==='A' ? 25 : 20}/><button className="text-button" onClick={finish}>End session</button></div></div>
    {done ? <section className="card empty-state" aria-busy={busy}><Icon name="check" size={28}/><h2>You’ve worked through this queue.</h2><p className="muted">{busy ? 'Opening more exercises…' : deck==='B' ? `You’ve finished the ${data.state.current_node} grammar queue. Keep going at your own pace.` : 'Today’s vocabulary queue is complete. Keep exploring at your own pace.'}</p><div className="ratings"><button className="primary" disabled={busy} onClick={finish}>Back to study plan</button>{canExplore && <button disabled={busy} onClick={() => setExploring(true)}>{deck==='A' ? 'Continue exploring words' : followingNode ? `Explore ${followingNode} →` : 'Practice round'}</button>}</div></section> : <section className="card" aria-label="Current exercise">
      <form onSubmit={submit}>
        <div className={`prompt${card.mode==='B2' ? ' prompt-sentence' : ''}`}><SentenceText key={`${card.key}:${card.mode==='B2' ? card.cues : card.prompt}`} text={card.mode==='B2' ? card.cues : card.prompt} renderBlank={card.mode==='B2' ? undefined : inputField}/></div>
        {deck==='B' && <p className="cue">{card.mode==='B2' ? card.prompt : card.cues}</p>}
        {card.mode==='B2' && <div className="sentence-answer">{inputField(0)}</div>}
        {deck==='A' && <div aria-live="polite">
          {hintStage>=1 && <p className="cue" lang="de"><SentenceText key={`${card.key}:german-hint`} text={germanHint(card.cloze!)}/></p>}
          {hintStage>=2 && <p className="cue" lang="en">{data.vocab.find(item=>item.id===card.id)?.gloss_en}</p>}
        </div>}
        {result===null ? <><div className="answer-tools"><div className="letters" aria-label="German characters">{['ä','ö','ü','ß'].map(letter => <button key={letter} type="button" onMouseDown={e => e.preventDefault()} onClick={() => insert(letter)}>{letter}</button>)}</div><span className="small muted">Or type &quot;a for ä</span></div><button className="primary" type="submit">Check answer <kbd>Enter</kbd></button></> : <>
          <p className={`feedback-label ${result ? 'feedback-good' : ''}`} role="status">{result ? 'That’s right.' : 'Compare your answer below.'}</p>
          <Diff typed={input} expected={card.expected} prompt={card.mode==='B1'?card.prompt:undefined} />
          <div className="ratings"><button className="primary" type="button" onClick={() => rate(result)}>Continue <kbd>Enter</kbd></button><button type="button" onClick={() => rate(false)}>Again <kbd>1</kbd></button>{result ? <button type="button" onClick={() => rate(true)}>Good <kbd>2</kbd></button> : <button type="button" onClick={() => rate(true,true)}>Accept my answer <kbd>O</kbd></button>}{deck==='B' && <button type="button" onClick={() => void copy()}>Copy for help <kbd>?</kbd></button>}</div><span className="small muted" role="status">{copied}</span>
        </>}
      </form>
    </section>}
    {celebration&&<ReviewCelebration key={celebration.id} celebration={celebration.value} deck={deck}/>}
  </>;
}
