import type { Data, Gap, State } from './types.ts';
import type { SessionSnapshot } from './engine/session.ts';
import { persistStudy, requireStudyActive, study, studyActive, type Deck } from './studyStorage.ts';
const writes=new Set<Promise<unknown>>();
export function request<T>(route: string, body?: unknown): Promise<T> {
  if (body!==undefined) requireStudyActive();
  return sendRequest<T>(route,body);
}
function sendRequest<T>(route:string,body?:unknown):Promise<T> {
  const result=performRequest<T>(route,body);
  if (body!==undefined) {
    writes.add(result);
    void result.then(()=>writes.delete(result),()=>writes.delete(result));
  }
  return result;
}
async function performRequest<T>(route: string, body?: unknown): Promise<T> {
  const payload=body===undefined ? undefined : {...body as Record<string,unknown>};
  if (payload && !payload.request_id) payload.request_id=crypto.randomUUID();
  const response=await fetch(`/api/${route}`,payload===undefined ? undefined : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true});
  const result=await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Request failed');
  return result as T;
}
export const loadData=() => request<Data>('data');
export const loadLive=() => request<{state:State;gaps:Gap[]}>('live');
const pending=study.pending;
let saving: Promise<void>|undefined, failed=false;
const listeners=new Set<() => void>();
export const saveFailed=() => failed;
export const hasPendingSaves=() => pending.length>0;
export function subscribeSave(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function notify() { for (const listener of listeners) listener(); }
export function save(route: string, body: unknown, checkpoint?:{deck:Deck;snapshot:SessionSnapshot}) {
  requireStudyActive();
  const payload={...body as Record<string,unknown>};
  pending.push({route,body:{...payload,request_id:payload.request_id ?? crypto.randomUUID()}});
  if (checkpoint) study.sessions[checkpoint.deck]=checkpoint.snapshot;
  void retrySaves();
}
export function retrySaves(): Promise<void> {
  if (!studyActive()) return saving ?? Promise.resolve();
  if (!pending.length) {
    if (failed && !saving) {
      try { persistStudy(); failed=false; notify(); } catch { /* Retain the storage failure until a durable write succeeds. */ }
    }
    return saving ?? Promise.resolve();
  }
  // Persist the review and its matching session checkpoint in one browser write,
  // including new ratings queued while an earlier request is still in flight.
  try { persistStudy(); } catch { failed=true; notify(); return Promise.resolve(); }
  if (saving) return saving;
  saving=flush().finally(() => { saving=undefined; notify(); if (pending.length && !failed) void retrySaves(); });
  return saving;
}
async function flush() {
  try {
    while (pending.length) {
      const next=pending[0];
      await sendRequest(next.route,next.body);
      pending.shift();
      persistStudy();
    }
    failed=false;
  } catch { failed=true; }
}
// Called while draining, before the browser lock is released. Failed HTTP saves
// remain in the durable outbox for the next owner to retry with the same IDs.
export async function drainSaves() {
  await saving;
  await Promise.allSettled([...writes]);
  persistStudy();
}
