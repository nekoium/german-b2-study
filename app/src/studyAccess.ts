export type StudyAccess = 'checking'|'ready'|'blocked'|'moved'|'unsupported'|'error';
const lockName='german-b2-study';
const ownerKey='german-b2-study-owner';
const handoffKey='german-b2-study-handoff';

export function startStudyAccess({takeover=false,onState,onAcquire,onRelease}: {
  takeover?: boolean;
  onState: (state:StudyAccess,error?:string)=>void;
  onAcquire: ()=>void;
  onRelease: ()=>Promise<void>;
}) {
  let stopped=false, owned=false, yielding=false, release:(()=>void)|undefined;
  const token=crypto.randomUUID(), abort=new AbortController();
  let timer:ReturnType<typeof setTimeout>;
  function state(next:StudyAccess,error?:string) { if (!stopped) onState(next,error); }
  function yieldStudy() {
    if (!owned || yielding) return;
    yielding=true;
    // onRelease disables edits before its first await; retain the lock if persistence fails.
    void onRelease().then(()=>{
      if (localStorage.getItem(ownerKey)===token) localStorage.removeItem(ownerKey);
      release?.();
    }).catch(()=>{yielding=false;state('error','Your notebook could not be saved for the other tab. Keep this tab open and check browser storage.');});
  }
  function handoff(event:StorageEvent) {
    if (event.key!==handoffKey || !event.newValue) return;
    try { if (JSON.parse(event.newValue).owner===token) yieldStudy(); } catch { /* Ignore unrelated storage messages. */ }
  }
  const stop=()=>{
    stopped=true; clearTimeout(timer); abort.abort();
    window.removeEventListener('storage',handoff);
    yieldStudy();
  };
  state('checking');
  if (!navigator.locks) { state('unsupported'); return stop; }
  window.addEventListener('storage',handoff);
  timer=setTimeout(()=>{ abort.abort(); state('blocked'); },takeover ? 8000 : 800);
  void navigator.locks.request(lockName,{signal:abort.signal},async ()=>{
    clearTimeout(timer);
    if (stopped) return;
    const held=new Promise<void>(resolve=>{release=resolve;});
    localStorage.setItem(ownerKey,token);
    owned=true;
    try { onAcquire(); state('ready'); await held; }
    finally { owned=false; }
  }).catch(error=>{
    clearTimeout(timer);
    if (error.name!=='AbortError') state('error','This browser could not open a safe study session. Check browser storage, then try again.');
  });
  if (takeover) {
    try {
      const owner=localStorage.getItem(ownerKey);
      if (owner) localStorage.setItem(handoffKey,JSON.stringify({owner,requester:token}));
    } catch { /* The lock request still handles a tab that is closing. */ }
  }
  return stop;
}
