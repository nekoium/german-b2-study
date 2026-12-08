import { afterEach, beforeEach, expect, it, vi } from 'vitest';
beforeEach(async()=>{(await import('./studyStorage.ts')).setStudyPhase('active');});
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
it('keeps failed background saves in memory and retries them in order',async()=>{
  const api=await import('./api.ts');
  const fetch=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ok:true,json:async()=>({})});
  vi.stubGlobal('fetch',fetch);
  api.save('review',{id:1});
  await api.retrySaves();expect(api.saveFailed()).toBe(true);expect(api.hasPendingSaves()).toBe(true);
  api.save('review',{id:2});await api.retrySaves();expect(api.saveFailed()).toBe(false);expect(api.hasPendingSaves()).toBe(false);
  expect(fetch.mock.calls.every(call=>call[1].keepalive===true)).toBe(true);
  const sent=fetch.mock.calls.map(call=>JSON.parse(call[1].body));
  expect(sent.map(({id})=>id)).toEqual([1,1,2]);
  expect(sent[0].request_id).toBe(sent[1].request_id);
  expect(sent[2].request_id).not.toBe(sent[0].request_id);
});
it('keeps undo/redo behind an in-flight review with stable IDs and a durable checkpoint',async()=>{
  const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)});
  const api=await import('./api.ts');
  let finish!:(value:unknown)=>void;
  const fetch=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;})).mockResolvedValue({ok:true,json:async()=>({})});vi.stubGlobal('fetch',fetch);
  api.save('review',{request_id:'review-one',history_session:'my-session'});
  api.save('review/history',{history_session:'my-session',review_id:'review-one',action:'undo'});
  api.save('review/history',{history_session:'my-session',review_id:'review-one',action:'redo'});
  expect(JSON.parse(values.get('german-b2-study-v1')!).pending.map((item:any)=>item.route)).toEqual(['review','review/history','review/history']);
  finish({ok:true,json:async()=>({})});await api.retrySaves();
  expect(fetch.mock.calls.map(call=>JSON.parse(call[1].body).action??'review')).toEqual(['review','undo','redo']);
  expect(JSON.parse(fetch.mock.calls[0][1].body).request_id).toBe('review-one');expect(api.hasPendingSaves()).toBe(false);
});
it('waits for in-flight saves before a live-state refresh can proceed',async()=>{
  const api=await import('./api.ts');
  let resolve!:(value:unknown)=>void;
  vi.stubGlobal('fetch',vi.fn(()=>new Promise(r=>{resolve=r;})));
  expect(api.hasPendingSaves()).toBe(false);
  api.save('review',{id:1});expect(api.hasPendingSaves()).toBe(true);
  let complete=false;const flush=api.retrySaves().then(()=>{complete=true;});
  await Promise.resolve();expect(complete).toBe(false);
  resolve({ok:true,json:async()=>({})});await flush;expect(complete).toBe(true);expect(api.hasPendingSaves()).toBe(false);
});
