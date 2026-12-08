import { createEmptyCard, fsrs, generatorParameters, Rating, type Card } from 'ts-fsrs';
import type { CardState, Gap, State, StoredCard, Vocab } from '../types.ts';
const scheduler = fsrs(generatorParameters({request_retention:0.9,maximum_interval:14,enable_fuzz:false,enable_short_term:false}));
export function localDate(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
export function due(card: StoredCard|null, now = new Date()) {
  const tomorrow = new Date(now); tomorrow.setHours(24,0,0,0);
  return card !== null && new Date(card.due).getTime() < tomorrow.getTime();
}
export function completedToday(card: CardState|undefined, now = new Date()) { return !!card?.fsrs?.last_review && localDate(new Date(card.fsrs.last_review)) === localDate(now); }
export function validGaps(gaps: Gap[], vocab: Vocab[], rules: string[]) { return gaps.filter(g => g && typeof g==='object' && (g.type === 'vocab' ? vocab.some(v => v.id === g.target_id) : g.type === 'grammar' && rules.includes(g.target_id))); }
export function effectiveMastered(id: string, state: State, gaps: Gap[]) { return !!state.cards[`vocab:${id}`]?.mastered && !gaps.some(g => !g.resolved && g.type === 'vocab' && g.target_id === id); }
export function completeCard(previous: CardState, vocab: boolean, now = new Date()): CardState {
  const old = previous.fsrs;
  const card: Card = old ? {...old,due:new Date(old.due),last_review:old.last_review ? new Date(old.last_review) : undefined} : createEmptyCard(now);
  const result = scheduler.next(card,now,Rating.Good).card;
  return {...previous,...(vocab ? {mastered:true} : {}),fsrs:JSON.parse(JSON.stringify(result)) as StoredCard};
}
export function attempt(streak: number, pass: boolean, practice = false, target = 2) {
  const next = practice ? 0 : pass ? streak+1 : 0;
  return {streak:next,complete:!practice && next >= target};
}
export function reinsert<T>(remaining: T[], item: T) { const next = [...remaining]; next.splice(Math.min(4,next.length),0,item); return next; }
