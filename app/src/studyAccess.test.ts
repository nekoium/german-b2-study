import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startStudyAccess, type StudyAccess } from './studyAccess.ts';

type Job={signal:AbortSignal;callback:()=>Promise<void>;resolve:()=>void;reject:(error:unknown)=>void};
class Locks {
  queue:Job[]=[];
  current?:Job;
  request(_name:string,{signal}:{signal:AbortSignal},callback:()=>Promise<void>) {
    return new Promise<void>((resolve,reject)=>{
      const job={signal,callback,resolve,reject};
      signal.addEventListener('abort',()=>{
        if (this.current===job) return;
        this.queue=this.queue.filter(item=>item!==job);
        reject(new DOMException('Aborted','AbortError'));
      });
      this.queue.push(job); this.next();
    });
  }
  next() {
    if (this.current) return;
    const job=this.queue.shift(); if (!job) return;
    this.current=job;
    void Promise.resolve().then(job.callback).then(job.resolve,job.reject).finally(()=>{this.current=undefined;this.next();});
  }
}
let locks:Locks, events:EventTarget, values:Map<string,string>;
const stops:(()=>void)[]=[];
function tab(takeover=false,release=vi.fn(async()=>{})) {
  const states:StudyAccess[]=[], acquire=vi.fn();
  const stop=startStudyAccess({takeover,onState:state=>states.push(state),onAcquire:acquire,onRelease:release});
  stops.push(stop);
  return {states,acquire,release,stop};
}
const settle=()=>vi.advanceTimersByTimeAsync(0);
beforeEach(()=>{
  vi.useFakeTimers(); locks=new Locks();events=new EventTarget();values=new Map();
  vi.stubGlobal('navigator',{locks}); vi.stubGlobal('window',events);
  vi.stubGlobal('localStorage',{
    getItem:(key:string)=>values.get(key)??null,
    setItem:(key:string,value:string)=>{
      values.set(key,value);
      const event=Object.assign(new Event('storage'),{key,newValue:value});
      queueMicrotask(()=>events.dispatchEvent(event));
    },
    removeItem:(key:string)=>values.delete(key)
  });
});
afterEach(async()=>{for (const stop of stops.splice(0)) stop();await settle();vi.useRealTimers();vi.unstubAllGlobals();});

describe('study tab ownership',()=>{
  it('acquires one writer and shows a genuine competing tab after the grace period',async()=>{
    const first=tab();await settle();const second=tab();await vi.advanceTimersByTimeAsync(800);
    expect(first.states).toEqual(['checking','ready']);expect(first.acquire).toHaveBeenCalledOnce();
    expect(second.states).toEqual(['checking','blocked']);expect(second.acquire).not.toHaveBeenCalled();
    expect(locks.queue).toHaveLength(0);
  });
  it('hands off only after the old owner has durably drained its writes',async()=>{
    let finish!:()=>void;
    const first=tab(false,vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;})));await settle();
    const second=tab(true);await settle();
    expect(first.release).toHaveBeenCalledOnce();expect(second.acquire).not.toHaveBeenCalled();
    finish();await settle();
    expect(second.states).toEqual(['checking','ready']);expect(second.acquire).toHaveBeenCalledOnce();
    expect(first.acquire).toHaveBeenCalledOnce();
    const resumed=tab(true);await settle();expect(second.release).toHaveBeenCalledOnce();expect(resumed.acquire).toHaveBeenCalledOnce();
  });
  it('waits through reload/StrictMode cleanup before reading the next session',async()=>{
    let finish!:()=>void;
    const first=tab(false,vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;})));await settle();first.stop();
    const remount=tab();await vi.advanceTimersByTimeAsync(50);
    expect(remount.acquire).not.toHaveBeenCalled();
    finish();await settle();
    expect(remount.states).toEqual(['checking','ready']);expect(first.states).toEqual(['checking','ready']);
  });
  it('cancels a remount before its queued acquisition without creating a ghost owner',async()=>{
    const abandoned=tab();abandoned.stop();const remount=tab();await settle();
    expect(abandoned.acquire).not.toHaveBeenCalled();expect(remount.acquire).toHaveBeenCalledOnce();
  });
  it('does not let a delayed handoff message evict the next owner',async()=>{
    const first=tab();await settle();const oldToken=values.get('german-b2-study-owner');
    const second=tab(true);await settle();
    events.dispatchEvent(Object.assign(new Event('storage'),{key:'german-b2-study-handoff',newValue:JSON.stringify({owner:oldToken})}));
    await settle();expect(second.release).not.toHaveBeenCalled();expect(first.release).toHaveBeenCalledOnce();
  });
  it('never steals a lock from an unresponsive or older tab',async()=>{
    void locks.request('german-b2-study',{signal:new AbortController().signal},()=>new Promise(()=>{}));
    const waiting=tab(true);await vi.advanceTimersByTimeAsync(8000);
    expect(waiting.states).toEqual(['checking','blocked']);expect(waiting.acquire).not.toHaveBeenCalled();expect(locks.current).toBeDefined();
  });
  it('keeps the lock when the outgoing notebook cannot be persisted',async()=>{
    const first=tab(false,vi.fn(async()=>{throw Error('storage full');}));await settle();
    const second=tab(true);await vi.advanceTimersByTimeAsync(8000);
    expect(first.states.at(-1)).toBe('error');expect(second.states.at(-1)).toBe('blocked');expect(second.acquire).not.toHaveBeenCalled();
  });
  it('reports missing Web Locks separately and never enables an unsafe writer',async()=>{
    vi.stubGlobal('navigator',{});const unsupported=tab();await settle();
    expect(unsupported.states).toEqual(['checking','unsupported']);expect(unsupported.acquire).not.toHaveBeenCalled();
  });
  it('reports denied browser storage separately from another open tab',async()=>{
    vi.stubGlobal('localStorage',{setItem:()=>{throw Error('storage denied');}});
    const denied=tab();await settle();expect(denied.states.at(-1)).toBe('error');expect(denied.acquire).not.toHaveBeenCalled();
  });
});
