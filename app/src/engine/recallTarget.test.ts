import { describe, expect, it } from 'vitest';
import { State as FSRSState } from 'ts-fsrs';
import type { Data } from '../types.ts';
import { completeCard } from './scheduler.ts';
import { DrillSession, type SessionSnapshot } from './session.ts';

const earlier=new Date(2020,0,1,12);
function fixture(deck:'A'|'B', learned=false) {
  const id=deck==='A'?'word':'L0.1',key=`${deck==='A'?'vocab':'grammar'}:${id}`;
  const data:Data={vocab:[{id,lemma:'lernen',pos:'verb',section:1,gloss_en:'learn',gender:null,plural:null,n_declension:false,aux:'haben',partizip2:'gelernt',pres_3sg:'lernt',separable_prefix:null,valency:null,min_node:'L0',tags:[],bootstrapped:false}],
    cloze:[{id:'cloze',vocab_id:id,sentence_masked:'Er _____.',answers:['lernt'],cue:'learn',answer_type:'word',source:null}],
    templates:[{id:'template',rule_id:id,node:'L0',mode:'B1',slots:{},prompt_template:'Er _____.',cues_template:'lernen',answer_builder:'Er lernt.'}],gaps:[],
    state:{schema_version:1,day:1,current_node:'L0',cards:{[key]:learned?completeCard({fsrs:null},deck==='A',earlier):{fsrs:null}},batches:{'1':[id]},session_log:{}}};
  return {data,id,key,session:new DrillSession(data,deck)};
}
function check(session:DrillSession,pass=true) {
  const card=session.current()!;
  return session.rate(card,pass,false,pass?card.expected:['wrong'],1);
}
function roundTrip(session:DrillSession) {
  const restored=DrillSession.restore(session.data,session.deck,JSON.parse(JSON.stringify(session.snapshot())));
  expect(restored).not.toBeNull();return restored!;
}

describe.each(['A','B'] as const)('Deck %s recall targets',deck=>{
  it('requires two consecutive recalls for a new card',()=>{
    const {session}=fixture(deck);
    expect(session.recallTarget(session.current()!)).toBe(2);
    expect([check(session),check(session)].map(review=>review.entry.fsrs)).toEqual([false,true]);
    expect(session.current()).toBeNull();
  });
  it('completes a due review in one recall and schedules FSRS exactly once',()=>{
    const {data,key,session}=fixture(deck,true),before=structuredClone(data.state.cards[key]);
    expect(session.recallTarget(session.current()!)).toBe(1);
    const review=check(session);
    expect(review.entry.fsrs).toBe(true);expect(review.entry.rating).toBe('Good');
    expect(data.state.cards[key].fsrs!.reps).toBe(before.fsrs!.reps+1);
    expect(data.state.cards[key].fsrs!.last_review).not.toBe(before.fsrs!.last_review);
    expect(session.current()).toBeNull();
  });
  it.each([FSRSState.Learning,FSRSState.Relearning])('keeps FSRS learning state %s on two recalls even with scheduling data',state=>{
    const {data,key}=fixture(deck,true);data.state.cards[key].fsrs!.state=state;
    const session=new DrillSession(data,deck);
    expect(session.recallTarget(session.current()!)).toBe(2);
    expect([check(session),check(session)].map(review=>review.entry.fsrs)).toEqual([false,true]);
  });
  it('requires two after Again, retains fallback after a pass/reload, and resets on another miss',()=>{
    let {session}=fixture(deck,true);
    const before=structuredClone(session.data.state.cards);
    expect(check(session,false).entry.fsrs).toBe(false);
    expect(session.recallTarget(session.current()!)).toBe(2);
    expect(check(session).entry.fsrs).toBe(false);
    session=roundTrip(session);
    expect(session.recallTarget(session.current()!)).toBe(2);
    expect(session.streaks[session.current()!.id]).toBe(1);
    expect(check(session,false).entry.fsrs).toBe(false);
    expect(session.data.state.cards).toEqual(before);
    expect([check(session),check(session)].map(review=>review.entry.fsrs)).toEqual([false,true]);
    expect(session.current()).toBeNull();
  });
  it('round-trips untouched review and learning targets without changing the queue or scheduling',()=>{
    for(const learned of [false,true]) {
      const {session}=fixture(deck,learned);const current=session.current(),before=session.snapshot();
      const restored=roundTrip(session);
      expect(restored.recallTarget(restored.current()!)).toBe(learned?1:2);
      expect(restored.current()).toEqual(current);expect(restored.snapshot()).toEqual(before);
    }
  });
  it('migrates legacy untouched reviews to one but retains missed and ambiguous partial progress',()=>{
    const {session,id}=fixture(deck,true);session.current();
    const saved:SessionSnapshot=JSON.parse(JSON.stringify(session.snapshot()));delete saved.relearning;
    const restored=DrillSession.restore(session.data,deck,saved)!;
    expect(restored.recallTarget(restored.current()!)).toBe(1);
    expect(check(restored).entry.fsrs).toBe(true);
    for(const streak of [0,1,2,3]) {
      const {session:old}=fixture(deck,true);old.current();
      const legacy:SessionSnapshot=JSON.parse(JSON.stringify(old.snapshot()));delete legacy.relearning;
      legacy.streaks[id]=streak;legacy.missed=streak===0?[id]:[];
      const resumed=DrillSession.restore(old.data,deck,legacy)!,progress=Math.min(streak,1);
      expect(resumed.recallTarget(resumed.current()!)).toBe(2);expect(resumed.streaks[id]).toBe(progress);
      const reviews=[];for(let n=progress;n<2;n++) reviews.push(check(resumed));
      expect(reviews.at(-1)!.entry.fsrs).toBe(true);expect(resumed.current()).toBeNull();
    }
  });
  it('caps old satisfied learning/recovery streaks to one pending genuine rating without scheduling on restore',()=>{
    for(const learned of [false,true]) for(const streak of [2,3]) {
      const {session,id,data}=fixture(deck,learned);session.current();
      const saved=session.snapshot();saved.streaks[id]=streak;saved.relearning=learned?[id]:[];
      const before=structuredClone(data.state.cards),restored=DrillSession.restore(data,deck,saved)!;
      expect(restored.streaks[id]).toBe(1);expect(data.state.cards).toEqual(before);
      expect(roundTrip(restored).streaks[id]).toBe(1);
      expect(check(restored).entry.fsrs).toBe(true);expect(restored.current()).toBeNull();
    }
  });
  it('rejects malformed relearning checkpoints rather than losing fallback state',()=>{
    const {session}=fixture(deck,true);session.current();
    for(const relearning of [null,'word',['missing']]) {
      expect(DrillSession.restore(session.data,deck,{...session.snapshot(),relearning} as SessionSnapshot)).toBeNull();
    }
  });
});

it.each([1,2,3])('retains and caps legacy grammar recovery streak %s while the rule is hidden by a saved filter',streak=>{
  const {session,id}=fixture('B',true);session.current();
  const saved=session.snapshot();delete saved.relearning;
  saved.queue=[];saved.streaks[id]=streak;saved.missed=[id];saved.filter={mode:'B2',node:null};
  const restored=DrillSession.restore(session.data,'B',saved)!;
  restored.changeFilter({mode:'All',node:null});
  expect(restored.recallTarget(restored.current()!)).toBe(2);expect(restored.streaks[id]).toBe(1);
});

it('does not turn learned grammar practice or filter changes into one-check scheduling',()=>{
  const {session}=fixture('B',true);check(session,false);
  session.changeFilter({mode:'B1',node:null});expect(session.recallTarget(session.current()!)).toBe(2);
  session.startPractice();const before=structuredClone(session.data.state.cards);
  expect(session.current()!.practice).toBe(true);expect(check(session).entry.fsrs).toBe(false);
  expect(session.data.state.cards).toEqual(before);
});
