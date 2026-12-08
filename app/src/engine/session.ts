import { State as FSRSState } from 'ts-fsrs';
import type { CardState, Cloze, Data, Gap, Instance, Review } from '../types.ts';
import { emptyRewards, type RewardState } from './rewards.ts';
import { vocabularyExercise } from './vocabularyExercise.ts';
import { drawInstance } from './instantiate.ts';
import { resolvePlaceholders } from './inflect.ts';
import { attempt, completeCard, effectiveMastered, localDate, reinsert, validGaps } from './scheduler.ts';
import { chooseCloze, deckAQueue, deckBQueue, filteredTemplates, practiceRules, type Filter } from './queue.ts';
export interface DrillCard { key: string; id: string; prompt: string; cues: string; expected: string[]; mode: 'A'|'B1'|'B2'; cloze?: Cloze; instance?: Instance; practice: boolean }
export interface SessionSnapshot {
  encountered?:string[];
  relearning?:string[];
  rewards?:RewardState;
  version: 1; deck: 'A'|'B'; day: number; date: string; node: string;
  queue: string[]; practice: boolean; streaks: Record<string,number>;
  variations: Record<string,DrillCard>; cards: Record<string,CardState>;
  keep: string[]; missed: string[]; filter: Filter;
}
export class DrillSession {
  encountered:Set<string>;
  relearning=new Set<string>();
  rewards=emptyRewards();
  data: Data; deck: 'A'|'B'; queue: string[]; practice = false; streaks: Record<string,number> = {};
  variations: Record<string,DrillCard> = {}; cards: Record<string,CardState>; keep = new Set<string>(); missed = new Set<string>(); filter: Filter;
  constructor(data: Data, deck: 'A'|'B', filter: Filter = {mode:'All',node:null}) {
    this.data = data; this.deck = deck; this.filter = filter; this.cards = structuredClone(data.state.cards);
    this.encountered=new Set([...(data.reviewedTargets??[]),...Object.entries(data.state.cards).filter(([,card])=>card.fsrs||card.mastered||card.bootstrapped).map(([key])=>key)]);
    const gaps = this.gaps();
    this.queue = deck==='A' ? deckAQueue(data,gaps) : deckBQueue(this.templates(),data.state,gaps);
  }
  snapshot(): SessionSnapshot {
    return structuredClone({encountered:[...this.encountered],relearning:[...this.relearning],rewards:this.rewards,version:1,deck:this.deck,day:this.data.state.day,date:localDate(),node:this.data.state.current_node,queue:this.queue,practice:this.practice,streaks:this.streaks,variations:this.variations,cards:this.cards,keep:[...this.keep],missed:[...this.missed],filter:this.filter});
  }
  static restore(data:Data,deck:'A'|'B',saved:SessionSnapshot|undefined):DrillSession|null {
    if (!saved) return null;
    try {
      if (saved.version!==1 || saved.deck!==deck || saved.day!==data.state.day || saved.node!==data.state.current_node) return null;
      if ((!saved.queue.length || saved.practice) && saved.date!==localDate()) return null;
      const ids=new Set(deck==='A' ? data.vocab.map(v=>v.id) : data.templates.map(t=>t.rule_id));
      if (![saved.queue,saved.keep,saved.missed].every(list=>Array.isArray(list)&&list.every(id=>ids.has(id))) || typeof saved.practice!=='boolean' || !saved.filter || !['All','B1','B2'].includes(saved.filter.mode)) return null;
      if (!saved.cards || typeof saved.cards!=='object' || Array.isArray(saved.cards) || !saved.variations || typeof saved.variations!=='object') return null;
      if (saved.filter.node!==null && !/^L[0-9]$/.test(saved.filter.node)) return null;
      if (saved.relearning!==undefined && (!Array.isArray(saved.relearning) || !saved.relearning.every(id=>ids.has(id)))) return null;
      if (!Object.entries(saved.streaks).every(([id,n])=>ids.has(id)&&Number.isInteger(n)&&n>=0&&n<=3)) return null;
      const variations=structuredClone(saved.variations);
      for (const [id,card] of Object.entries(variations)) {
        if (!ids.has(id) || card.id!==id || card.key!==`${deck==='A'?'vocab':'grammar'}:${id}` || !Array.isArray(card.expected) || !card.expected.every(s=>typeof s==='string') || typeof card.prompt!=='string' || typeof card.cues!=='string') return null;
        if (deck==='A') {
          const cloze=data.cloze.find(c=>c.id===card.cloze?.id&&c.vocab_id===id);
          if (!cloze) return null;
          Object.assign(card,{cloze,...vocabularyExercise(cloze,data.vocab.find(item=>item.id===id)),cues:cloze.cue});
        } else {
          const template=data.templates.find(t=>t.id===card.instance?.template.id&&t.rule_id===id), instance=card.instance;
          if (!template || !instance) return null;
          for (const field of ['rule_id','node','mode','slots','answer_builder'] as const) if (JSON.stringify(template[field])!==JSON.stringify(instance.template[field])) return null;
          const prompt=resolvePlaceholders(template.prompt_template,instance.picked,template), cues=resolvePlaceholders(template.cues_template,instance.picked,template);
          Object.assign(card,{prompt,cues,instance:{...instance,template,prompt,cues}});
        }
        const key=card.key;
        if (saved.cards[key]?.fsrs?.last_review!==data.state.cards[key]?.fsrs?.last_review) return null;
      }
      const session=new DrillSession(data,deck,saved.filter);
      session.encountered=new Set([...session.encountered,...(saved.encountered??[])]);
      session.rewards=structuredClone(saved.rewards??emptyRewards());
      session.queue=[...saved.queue]; session.practice=saved.practice;
      session.streaks=structuredClone(saved.streaks); session.variations=variations;
      session.cards=structuredClone(saved.cards); session.keep=new Set(saved.keep); session.missed=new Set(saved.missed);
      // Legacy partial streaks cannot distinguish an untouched review from recovery after a miss.
      session.relearning=new Set(saved.relearning??[...saved.missed,...Object.keys(saved.streaks).filter(id=>saved.streaks[id]>0&&(saved.streaks[id]<3||saved.queue.includes(id)))]);
      for (const id of new Set([...session.queue,...session.relearning])) {
        const key=`${deck==='A'?'vocab':'grammar'}:${id}`;
        const target=session.recallTarget({id,key,practice:session.practice});
        // Finish legacy satisfied streaks with one genuine rating, not a fabricated recall.
        if ((session.streaks[id]??0)>=target) session.streaks[id]=target-1;
      }
      return session;
    } catch { return null; }
  }
  gaps(): Gap[] { return validGaps(this.data.gaps,this.data.vocab,[...new Set(this.data.templates.map(t => t.rule_id))]); }
  templates() {
    return filteredTemplates(this.data.templates,this.data.state.current_node,this.filter).filter(t => !this.missed.has(t.rule_id) || this.filter.mode==='All' || this.variations[t.rule_id]?.mode===this.filter.mode);
  }
  changeFilter(filter: Filter) {
    this.filter=filter;
    for (const id of this.keep) if (!this.missed.has(id)) this.keep.delete(id);
    this.practice=false;
    this.queue=deckBQueue(this.templates(),this.data.state,this.gaps());
  }
  startPractice(all = false) {
    this.practice=true;
    this.queue=practiceRules(this.templates(),this.data.state,all);
    this.keep.clear(); this.missed.clear();
  }
  current(): DrillCard|null {
    const count = this.queue.length;
    for (let n=0;n<count;n++) {
      const id = this.queue[0], key = `${this.deck==='A' ? 'vocab' : 'grammar'}:${id}`;
      if (this.keep.has(id) && this.variations[id]) return {...this.variations[id],practice:this.practice};
      const previous = this.variations[id];
      let next: DrillCard|null = null;
      if (this.deck==='A') {
        const chosen = chooseCloze(this.data.cloze.filter(c => c.vocab_id===id),this.cards[key]?.seen_cloze ?? []);
        if (chosen) {
          this.cards[key] = {...this.cards[key],seen_cloze:chosen.seen};
          next = {key,id,...vocabularyExercise(chosen.cloze,this.data.vocab.find(item=>item.id===id)),cues:chosen.cloze.cue,mode:'A',cloze:chosen.cloze,practice:false};
        }
      } else {
        const mastered = this.data.vocab.filter(v => effectiveMastered(v.id,this.data.state,this.gaps()));
        const instance = drawInstance(this.templates().filter(t => t.rule_id===id),mastered,previous?.instance);
        if (instance) next = {key,id,prompt:instance.prompt,cues:instance.cues,expected:instance.blanks,mode:instance.template.mode,instance,practice:this.practice};
      }
      if (next) { this.variations[id]=next; this.keep.add(id); return next; }
      this.queue.shift();
    }
    return null;
  }
  recallTarget(card:Pick<DrillCard,'id'|'key'|'practice'>):1|2 {
    return !card.practice && this.cards[card.key]?.fsrs?.state===FSRSState.Review && !this.relearning.has(card.id) ? 1 : 2;
  }
  firstEncounter(card:DrillCard) { return this.deck==='A'&&!this.encountered.has(card.key); }
  rate(card: DrillCard, pass: boolean, overridden: boolean, input: string[], latency: number, now = new Date()): Review {
    this.encountered.add(card.key);
    if (!pass && !card.practice) this.relearning.add(card.id);
    const result = attempt(this.streaks[card.id] ?? 0,pass,card.practice,this.recallTarget(card));
    this.streaks[card.id]=result.streak;
    if (pass) { this.keep.delete(card.id); this.missed.delete(card.id); }
    else this.missed.add(card.id);
    let resolved: string[] = [];
    if (result.complete) {
      this.relearning.delete(card.id);
      this.cards[card.key]=completeCard(this.cards[card.key] ?? {fsrs:null},this.deck==='A',now);
      resolved=this.gaps().filter(g => !g.resolved && g.type===(this.deck==='A' ? 'vocab' : 'grammar') && g.target_id===card.id).map(g => g.id);
      this.data.state.cards[card.key]=this.cards[card.key];
      this.data.gaps=this.data.gaps.map(g => resolved.includes(g.id) ? {...g,resolved:true} : g);
    }
    this.queue=this.queue.slice(1);
    if (!result.complete && !(card.practice && pass)) this.queue=card.practice ? [...this.queue,card.id] : reinsert(this.queue,card.id);
    return {entry:{timestamp:now.toISOString(),card_key:card.key,rating:pass?'Good':'Again',overridden,latency_ms:Math.max(0,Math.round(latency)),deck:this.deck,item_id:card.cloze?.id ?? card.instance!.template.id,user_input:[...input],fsrs:result.complete},card:this.cards[card.key] ?? {fsrs:null},resolved_gap_ids:resolved};
  }
}
