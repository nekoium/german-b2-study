import type { CardState, Gap } from '../types.ts';
import { rewardForReview, type RewardState } from './rewards.ts';
import { DrillSession, type DrillCard, type SessionSnapshot } from './session.ts';
interface Checkpoint { session:SessionSnapshot; card?:CardState; gaps:Gap[] }
interface Entry { id:string; key:string; before:Checkpoint; after:Checkpoint }
export class ReviewHistory {
  readonly id=crypto.randomUUID();
  entries:Entry[]=[];
  cursor=0;
  get canUndo() { return this.cursor>0; }
  get canRedo() { return this.cursor<this.entries.length; }
  clearRedo() { this.entries.splice(this.cursor); }
  private checkpoint(session:DrillSession,key:string):Checkpoint {
    return {session:session.snapshot(),card:structuredClone(session.data.state.cards[key]),gaps:structuredClone(session.data.gaps)};
  }
  rate(session:DrillSession,card:DrillCard,pass:boolean,overridden:boolean,input:string[],latency:number,rewards?:RewardState) {
    const before=this.checkpoint(session,card.key),id=crypto.randomUUID(),firstEncounter=session.firstEncounter(card);
    const review={...session.rate(card,pass,overridden,input,latency),request_id:id,history_session:this.id};
    session.rewards=rewards??rewardForReview(session.rewards,{key:card.key,pass,overridden,hinted:true,complete:review.entry.fsrs,firstEncounter}).state;
    const next=session.current(),after=this.checkpoint(session,card.key);
    this.entries.splice(this.cursor,this.entries.length-this.cursor,{id,key:card.key,before,after});this.cursor++;
    return {review,next};
  }
  move(session:DrillSession,action:'undo'|'redo') {
    const entry=this.entries[this.cursor-(action==='undo'?1:0)];
    if (!entry) throw Error('No review available.');
    const checkpoint=action==='undo'?entry.before:entry.after;
    if (checkpoint.card) session.data.state.cards[entry.key]=structuredClone(checkpoint.card);else delete session.data.state.cards[entry.key];
    session.data.gaps=structuredClone(checkpoint.gaps);
    const restored=DrillSession.restore(session.data,session.deck,checkpoint.session);
    if (!restored) throw Error('This study session changed. Reopen the deck before continuing.');
    this.cursor+=action==='undo'?-1:1;
    return {session:restored,command:{history_session:this.id,review_id:entry.id,action}};
  }
}
export function reviewHistoryShortcut(event:{key:string;ctrlKey:boolean;metaKey:boolean;altKey:boolean;shiftKey:boolean},editing:boolean) {
  if (editing || !(event.ctrlKey||event.metaKey) || event.altKey) return;
  const key=event.key.toLowerCase();
  if (key==='z') return event.shiftKey?'redo':'undo';
  if (key==='y') return 'redo';
}
