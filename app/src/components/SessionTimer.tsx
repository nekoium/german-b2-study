import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.tsx';

export default function SessionTimer({minutes}: {minutes:number}) {
  const [visible,setVisible]=useState(false);
  const [duration,setDuration]=useState(String(minutes));
  const [remaining,setRemaining]=useState<number|null>(null);
  const [running,setRunning]=useState(false);
  const deadline=useRef(0);
  const container=useRef<HTMLDivElement>(null);
  const toggle=useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!visible) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setVisible(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key==='Escape') { setVisible(false); toggle.current?.focus(); }
    }
    document.addEventListener('pointerdown',dismiss);
    document.addEventListener('keydown',escape);
    return () => {document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape);};
  },[visible]);
  const valid=Number.isInteger(Number(duration)) && Number(duration)>=1 && Number(duration)<=120;
  useEffect(() => {
    if (!running) return;
    function tick() {
      const next=Math.max(0,Math.ceil((deadline.current-Date.now())/1000));
      setRemaining(next);
      if (!next) setRunning(false);
    }
    tick();
    const interval=setInterval(tick,250);
    return () => clearInterval(interval);
  },[running]);
  function start() {
    if (!valid) return;
    const seconds=remaining ?? Number(duration)*60;
    deadline.current=Date.now()+seconds*1000;
    setRemaining(seconds); setRunning(true);
  }
  function pause() {
    setRemaining(Math.max(0,Math.ceil((deadline.current-Date.now())/1000)));
    setRunning(false);
  }
  return <div className="session-timer" ref={container}>
    <button ref={toggle} className="text-button" aria-expanded={visible} aria-controls="session-timer-panel" onClick={() => setVisible(!visible)}><Icon name="clock" size={16}/>{visible ? 'Hide timer' : 'Timer'}</button>
    {visible && <section className="timer-panel" id="session-timer-panel" aria-label="Optional session timer">
      <div className="row"><strong className="small">Your pace, your choice</strong>{remaining!==null && <span className="timer" role="timer" aria-label="Time remaining">{Math.floor(remaining/60).toString().padStart(2,'0')}:{(remaining%60).toString().padStart(2,'0')}</span>}</div>
      <p className="small muted">A gentle reminder. Practice stays open when time is up.</p>
      <div className="timer-controls">
        <label className="small">Minutes <input type="number" min="1" max="120" step="1" value={duration} disabled={remaining!==null} onChange={event => setDuration(event.target.value)} aria-invalid={!valid}/></label>
        {running ? <button onClick={pause}>Pause</button> : <button disabled={!valid || remaining===0} onClick={start}>{remaining===null ? 'Start timer' : 'Resume'}</button>}
        {remaining!==null && <button onClick={() => {setRunning(false);setRemaining(null);}}>Reset</button>}
      </div>
      {!valid && <p className="small" role="status">Choose a whole number from 1 to 120 minutes.</p>}
      {remaining===0 && <p className="timer-finished" role="status">Your timer has finished. Keep going or take a break.</p>}
    </section>}
  </div>;
}
