import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CardState, Cloze, Gap, Review, ReviewEntry, State, Template, Vocab } from '../src/types.ts';
import { prepareReviewHistory, restoreReviewHistory } from './reviewHistory.ts';
import { localDate } from '../src/engine/scheduler.ts';
import { exploreBatch, nextNode } from '../src/engine/queue.ts';
const ROOT = path.resolve(import.meta.dirname,'..');
const isObject = (v: unknown): v is Record<string,unknown> => !!v && typeof v==='object' && !Array.isArray(v);
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
export async function createApp(dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.resolve(import.meta.dirname,'../../data'), port=8787) {
  const file = (name: string) => path.join(dataDir,name);
  const read = async <T>(name: string): Promise<T> => {
    try { return JSON.parse(await fs.readFile(file(name),'utf8')) as T; }
    catch (error) { throw new Error(`Cannot read valid JSON from ${name}: ${(error as Error).message}`); }
  };
  const [vocab,cloze,templates] = await Promise.all([read<Vocab[]>('vocab.json'),read<Cloze[]>('corpus-cloze.json'),read<Template[]>('grammar-templates.json')]);
  const rules = new Set(templates.map(t => t.rule_id));
  const known = new Set([...vocab.map(v => `vocab:${v.id}`),...Array.from(rules,r => `grammar:${r}`)]);
  const exists = async (name: string) => { try { await fs.access(file(name)); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code==='ENOENT') return false; throw e; } };
  const hasState=await exists('state.json'), hasGaps=await exists('gaps.json'), hasReviews=await exists('reviews.jsonl');
  // Validate every existing mutable file before creating any missing one.
  if (hasState) { const state=await read<State>('state.json'); check(isObject(state) && isObject(state.cards) && isObject(state.batches) && isObject(state.session_log),'Invalid state.json structure'); }
  if (hasGaps) check(Array.isArray(await read('gaps.json')),'Invalid gaps.json structure');
  const loggedRequests=new Set<string>();
  if (hasReviews) for (const line of (await fs.readFile(file('reviews.jsonl'),'utf8')).split('\n').filter(s => s.trim())) {
    try { const entry=JSON.parse(line); if (typeof entry.request_id==='string') loggedRequests.add(entry.request_id); }
    catch { throw new Error('Invalid JSON in reviews.jsonl; no files were written'); }
  }
  const initial: State = {schema_version:1,day:1,current_node:'L0',cards:Object.fromEntries(vocab.map(v => [`vocab:${v.id}`,{fsrs:null,mastered:v.bootstrapped,bootstrapped:v.bootstrapped,seen_cloze:[]}])),batches:{},session_log:{}};
  if (!hasState) await fs.writeFile(file('state.json'),JSON.stringify(initial,null,2));
  if (!hasGaps) await fs.writeFile(file('gaps.json'),'[]');
  if (!hasReviews) await fs.writeFile(file('reviews.jsonl'),'');
  let backedUp = false, writes = Promise.resolve();
  const serialize = <T>(work: () => Promise<T>) => {
    const next = writes.then(work); writes=next.then(() => {},() => {}); return next;
  };
  const backup = async () => {
    if (backedUp) return;
    await fs.mkdir(file('backup'),{recursive:true});
    const stamp=new Date().toISOString().replace(/[-:]/g,'');
    await fs.copyFile(file('state.json'),file(`backup/state-${stamp}.json`));
    await fs.copyFile(file('gaps.json'),file(`backup/gaps-${stamp}.json`));
    backedUp=true;
  };
  const atomic = (name:string,value:unknown)=>atomicText(name,JSON.stringify(value,null,2));
  const atomicText = async (name: string, value: string) => {
    await fs.writeFile(file(`${name}.tmp`),value);
    for (let retry=0;;retry++) {
      try { await fs.rename(file(`${name}.tmp`),file(name)); return; }
      catch (error) {
        if (!['EPERM','EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '') || retry>=5) throw error;
        await new Promise(resolve => setTimeout(resolve,50));
      }
    }
  };
  const live = async () => ({state:await read<State>('state.json'),gaps:await read<Gap[]>('gaps.json')});
  const validateCard = (card: unknown, key: string) => {
    check(isObject(card),'card must be an object');
    check(card.fsrs===null || isObject(card.fsrs),'Invalid fsrs card');
    if (isObject(card.fsrs)) {
      for (const field of ['stability','difficulty','scheduled_days','reps','lapses','state','learning_steps']) check(typeof card.fsrs[field]==='number' && Number.isFinite(card.fsrs[field]),`Invalid fsrs.${field}`);
      if (card.fsrs.elapsed_days!==undefined) check(typeof card.fsrs.elapsed_days==='number' && Number.isFinite(card.fsrs.elapsed_days),'Invalid fsrs.elapsed_days');
      check(typeof card.fsrs.due==='string' && Number.isFinite(Date.parse(card.fsrs.due)),'Invalid fsrs.due');
      check(typeof card.fsrs.last_review==='string' && Number.isFinite(Date.parse(card.fsrs.last_review)),'Invalid fsrs.last_review');
    }
    if (key.startsWith('vocab:')) {
      check(typeof card.mastered==='boolean' && typeof card.bootstrapped==='boolean','Invalid vocab flags');
      check(Array.isArray(card.seen_cloze) && card.seen_cloze.every(id => typeof id==='string' && cloze.some(c => c.id===id && `vocab:${c.vocab_id}`===key)),'Invalid seen_cloze');
    }
  };
  const validateReview = (body: Record<string,unknown>) => {
    const e=body.entry;
    check(isObject(e),'entry must be an object');
    check(typeof e.timestamp==='string' && Number.isFinite(Date.parse(e.timestamp)),'Invalid timestamp');
    check(typeof e.card_key==='string' && known.has(e.card_key),'Unknown card_key');
    check(e.rating==='Again' || e.rating==='Good','Invalid rating');
    check(typeof e.overridden==='boolean' && (!e.overridden || e.rating==='Good'),'Invalid overridden');
    check(typeof e.latency_ms==='number' && Number.isFinite(e.latency_ms) && e.latency_ms>=0,'Invalid latency_ms');
    check(e.deck==='A' || e.deck==='B','Invalid deck');
    check(typeof e.item_id==='string','Invalid item_id');
    const item=e.deck==='A' ? cloze.find(c => c.id===e.item_id && `vocab:${c.vocab_id}`===e.card_key) : templates.find(t => t.id===e.item_id && `grammar:${t.rule_id}`===e.card_key);
    check(item,'item_id does not match card_key and deck');
    check(Array.isArray(e.user_input) && e.user_input.every(v => typeof v==='string'),'Invalid user_input');
    if (e.deck==='A') check(e.user_input.length===(item as Cloze).answers.length || (item as Cloze).legacy_answer_counts?.includes(e.user_input.length),'Wrong number of inputs');
    else check(e.user_input.length===((item as Template).mode==='B2' ? 1 : (item as Template).prompt_template.split('_____').length-1),'Wrong number of inputs');
    check(typeof e.fsrs==='boolean' && (!e.fsrs || e.rating==='Good'),'Invalid fsrs completion');
    check(Array.isArray(body.resolved_gap_ids) && body.resolved_gap_ids.every(id => typeof id==='string'),'Invalid resolved_gap_ids');
    check(e.fsrs || body.resolved_gap_ids.length===0,'Only completion resolves gaps');
    validateCard(body.card,e.card_key);
    if (e.fsrs) check(isObject(body.card) && body.card.fsrs!==null,'Completion needs an FSRS card');
  };
  const server=http.createServer(async (req,res) => {
    const json=(status: number,value: unknown) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(value)); };
    if (![ `127.0.0.1:${port}`, `localhost:${port}` ].includes(req.headers.host ?? '')) { json(403,{error:'Forbidden Host'}); req.resume(); return; }
    try {
      const route=new URL(req.url ?? '/',`http://127.0.0.1:${port}`).pathname;
      if (req.method==='GET' && route==='/api/data') {
        const reviews=(await fs.readFile(file('reviews.jsonl'),'utf8')).split('\n').filter(line=>line.trim()).map(line=>JSON.parse(line));
        const reviewedTargets=[...new Set(reviews.map(entry=>entry.card_key).filter((key):key is string=>typeof key==='string'&&known.has(key)))];
        json(200,{vocab,cloze,templates,...await live(),reviewedTargets});return;
      }
      if (req.method==='GET' && route==='/api/live') { json(200,await live()); return; }
      if (req.method==='POST' && ['/api/review','/api/review/history','/api/batch','/api/batch/explore','/api/day/advance','/api/node/advance','/api/session'].includes(route)) {
        let length=0; const chunks: Buffer[]=[];
        for await (const chunk of req) { length+=chunk.length; if (length>65536) { json(400,{error:'Body exceeds 64 KB'}); return; } chunks.push(chunk); }
        let body: unknown;
        try { body=JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { json(400,{error:'Invalid JSON body'}); return; }
        check(isObject(body),'Body must be an object');
        if (body.request_id!==undefined) check(typeof body.request_id==='string' && /^[a-zA-Z0-9-]{1,128}$/.test(body.request_id),'Invalid request_id');
        if (route==='/api/batch') {
          check(Number.isInteger(body.day) && Number(body.day)>=1 && Number(body.day)<=14,'Invalid day');
          check(Array.isArray(body.ids) && body.ids.every(id => typeof id==='string' && vocab.some(v => v.id===id)) && new Set(body.ids).size===body.ids.length,'Invalid ids');
        }
        if (route==='/api/node/advance') check(typeof body.node==='string' && templates.some(t => t.node===body.node),'Invalid node');
        if (route==='/api/batch/explore') check(Number.isInteger(body.day) && Number(body.day)>=1 && Number(body.day)<=14,'Invalid day');
        if (body.history_session!==undefined) check(typeof body.history_session==='string' && /^[a-zA-Z0-9-]{1,128}$/.test(body.history_session),'Invalid history session');
        if (route==='/api/review/history') check(typeof body.review_id==='string' && typeof body.history_session==='string' && (body.action==='undo' || body.action==='redo') && typeof body.request_id==='string','Invalid review history command');
        if (route==='/api/session') { check(body.deck==='A' || body.deck==='B','Invalid deck'); check(typeof body.seconds==='number' && Number.isFinite(body.seconds) && body.seconds>=0,'Invalid seconds'); }
        const result=await serialize(async () => {
          const state=await read<State>('state.json'), gaps=await read<Gap[]>('gaps.json');
          const requestId=body.request_id as string|undefined;
          const applied=Array.isArray(state.applied_request_ids) ? state.applied_request_ids as string[] : [];
          if (requestId && applied.includes(requestId)) return {state};
          if (route==='/api/review') validateReview(body);
          if (route==='/api/node/advance') check(body.node===state.current_node || body.node===nextNode(templates,state.current_node),'Advance to the next node only');
          if (route==='/api/batch/explore') check(body.day===state.day,'Study day has changed; reload before exploring');
          await backup();
          if (route==='/api/review/history') {
            const restored=restoreReviewHistory(state,gaps,body.history_session as string,body.review_id as string,body.action as 'undo'|'redo');
            const lines=(await fs.readFile(file('reviews.jsonl'),'utf8')).split('\n').filter(line=>line.trim());
            const remaining=lines.filter(line=>JSON.parse(line).request_id!==body.review_id);
            if (body.action==='redo') remaining.push(JSON.stringify(restored.record));
            // Exact before/after values plus the final request marker make retries idempotent.
            await atomicText('reviews.jsonl',remaining.length?remaining.join('\n')+'\n':'');
            if (body.action==='undo') loggedRequests.delete(body.review_id as string);else loggedRequests.add(body.review_id as string);
            await atomic('gaps.json',restored.gaps);
            state.applied_request_ids=[...applied,requestId!];
            await atomic('state.json',state);
            return {state};
          }
          const history=route==='/api/review' && body.history_session && requestId ? prepareReviewHistory(state,gaps,body as unknown as Review,requestId,body.history_session as string) : undefined;
          if (history) await atomic('state.json',state); // Keep the inverse durable before changing review effects.
          else delete state.review_history;
          const session=(deck: 'A'|'B') => {
            const key=localDate();
            state.session_log[key] ??= {A:{reps:0,seconds:0},B:{reps:0,seconds:0}};
            state.session_log[key][deck] ??= {reps:0,seconds:0};
            return state.session_log[key][deck];
          };
          if (route==='/api/review') {
            const entry=body.entry as unknown as ReviewEntry;
            // The log marker also survives a crash between append and atomic state replacement.
            if (!requestId || !loggedRequests.has(requestId)) {
              await fs.appendFile(file('reviews.jsonl'),`${JSON.stringify({...entry,...(requestId ? {request_id:requestId} : {})})}\n`);
              if (requestId) loggedRequests.add(requestId);
            }
            if (entry.fsrs) state.cards[entry.card_key]={...state.cards[entry.card_key],...body.card as CardState};
            session(entry.deck).reps=history ? history.reps+1 : session(entry.deck).reps+1;
            if (entry.fsrs && (body.resolved_gap_ids as string[]).length) await atomic('gaps.json',gaps.map(g => g && typeof g==='object' && (body.resolved_gap_ids as string[]).includes(g.id) && g.type===(entry.deck==='A'?'vocab':'grammar') && `${entry.deck==='A'?'vocab':'grammar'}:${g.target_id}`===entry.card_key ? {...g,resolved:true} : g));
          }
          if (route==='/api/batch' && state.batches[String(body.day)]===undefined) state.batches[String(body.day)]=body.ids as string[];
          if (route==='/api/day/advance') state.day=Math.min(14,state.day+1);
          if (route==='/api/node/advance') state.current_node=body.node as string;
          let ids:string[]|undefined;
          if (route==='/api/batch/explore') {
            const reviews=(await fs.readFile(file('reviews.jsonl'),'utf8')).split('\n').filter(line=>line.trim()).map(line=>JSON.parse(line));
            ids=exploreBatch({vocab,cloze,templates,state,gaps,reviewedTargets:reviews.map(entry=>entry.card_key)});
            state.batches[state.day]=[...(state.batches[state.day] ?? []),...ids];
          }
          if (route==='/api/session' && Number(body.seconds)<=7200) session(body.deck as 'A'|'B').seconds+=Number(body.seconds);
          if (requestId) state.applied_request_ids=[...applied,requestId];
          await atomic('state.json',state);
          return {state,...(ids ? {ids} : {})};
        });
        json(200,result); return;
      }
      if (route.startsWith('/api/')) { json(404,{error:'Not found'}); return; }
      if (req.method!=='GET' && req.method!=='HEAD') { json(405,{error:'Method not allowed'}); return; }
      const dist=path.join(ROOT,'dist'), target=path.resolve(dist,`.${decodeURIComponent(route==='/'?'/index.html':route)}`);
      if (!target.startsWith(dist+path.sep)) { json(403,{error:'Forbidden path'}); return; }
      let content: Buffer;
      try { content=await fs.readFile(target); } catch { json(404,{error:'Not found'}); return; }
      const types: Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
      res.writeHead(200,{'Content-Type':types[path.extname(target)] ?? 'application/octet-stream'}); res.end(req.method==='HEAD'?undefined:content);
    } catch (error) { json(400,{error:(error as Error).message}); }
  });
  return server;
}
if (process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const port=Number(process.env.PORT ?? 8787);
    check(Number.isInteger(port) && port>=1 && port<=65535,'PORT must be an integer from 1 to 65535');
    const server=await createApp(undefined,port);
    server.on('error',error => { console.error(`Server failed: ${error.message}`); process.exitCode=1; });
    server.listen(port,'127.0.0.1',() => console.log(`German B2 ready at http://127.0.0.1:${port}`));
  }
  catch (error) { console.error(`Startup failed: ${(error as Error).message}`); process.exitCode=1; }
}
