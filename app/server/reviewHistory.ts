import type { CardState, Gap, Review, ReviewEntry, State } from '../src/types.ts';
import { localDate } from '../src/engine/scheduler.ts';
interface HistoryEntry {
  id:string; entry:ReviewEntry; date:string; beforeCard?:CardState; afterCard?:CardState;
  gaps:{id:string;before:boolean;after:boolean}[]; reps:number; hadDay:boolean; hadDeck:boolean;
}
interface History { session:string; cursor:number; entries:HistoryEntry[] }
export function prepareReviewHistory(state:State,gaps:Gap[],review:Review,id:string,session:string):HistoryEntry {
  let history=state.review_history as History|undefined;
  if (history?.session!==session) history={session,cursor:0,entries:[]};
  const existing=history.entries.find(item=>item.id===id);
  if (existing) return existing;
  const entry=review.entry,date=localDate(),log=state.session_log[date];
  const beforeCard=state.cards[entry.card_key];
  const item:HistoryEntry=structuredClone({id,entry,date,beforeCard,afterCard:entry.fsrs ? {...beforeCard,...review.card} : beforeCard,
    gaps:gaps.filter(g=>review.resolved_gap_ids.includes(g.id)&&g.type===(entry.deck==='A'?'vocab':'grammar')&&`${entry.deck==='A'?'vocab':'grammar'}:${g.target_id}`===entry.card_key).map(g=>({id:g.id,before:g.resolved,after:true})),
    reps:log?.[entry.deck]?.reps??0,hadDay:!!log,hadDeck:!!log?.[entry.deck]});
  history.entries.splice(history.cursor,history.entries.length-history.cursor,item);
  history.cursor++;state.review_history=history;
  return item;
}
export function restoreReviewHistory(state:State,gaps:Gap[],session:string,id:string,action:'undo'|'redo') {
  const history=state.review_history as History|undefined;
  const item=history?.entries[history.cursor-(action==='undo'?1:0)];
  if (!history || history.session!==session || !item || item.id!==id) throw Error('This review is no longer available to undo or redo in this session.');
  const undo=action==='undo',card=undo?item.beforeCard:item.afterCard;
  if (card) state.cards[item.entry.card_key]=structuredClone(card);else delete state.cards[item.entry.card_key];
  const restored=gaps.map(g=>{const change=item.gaps.find(change=>change.id===g.id);return change?{...g,resolved:undo?change.before:change.after}:g;});
  state.session_log[item.date]??={A:{reps:0,seconds:0},B:{reps:0,seconds:0}};
  const log=state.session_log[item.date];log[item.entry.deck]??={reps:0,seconds:0};
  log[item.entry.deck].reps=item.reps+(undo?0:1);
  if (undo && !item.hadDeck && !log[item.entry.deck].reps && !log[item.entry.deck].seconds) delete (log as Partial<typeof log>)[item.entry.deck];
  if (undo && !item.hadDay && Object.values(log).every(value=>!value.reps&&!value.seconds)) delete state.session_log[item.date];
  history.cursor+=undo?-1:1;
  return {gaps:restored,record:{...item.entry,request_id:item.id}};
}
