import type { Cloze, Data, Gap, State, Template, Vocab } from '../types.ts';
import { completedToday, due } from './scheduler.ts';
export function nextNode(templates: Template[], current: string): string|null {
  return [...new Set(templates.map(t => t.node))].sort((a,b) => nodeNumber(a)-nodeNumber(b)).find(node => nodeNumber(node)>nodeNumber(current)) ?? null;
}
export function exploreBatch(data: Data): string[] {
  const batch=new Set(data.state.batches[data.state.day] ?? []), encountered=new Set(data.reviewedTargets ?? []);
  return data.vocab.filter(v => !data.state.cards[`vocab:${v.id}`]?.mastered && !completedToday(data.state.cards[`vocab:${v.id}`]) && !batch.has(v.id) && data.cloze.some(c => c.vocab_id===v.id))
    .sort((a,b) => Number(!!data.state.cards[`vocab:${a.id}`]?.fsrs || encountered.has(`vocab:${a.id}`))-Number(!!data.state.cards[`vocab:${b.id}`]?.fsrs || encountered.has(`vocab:${b.id}`)) || nodeNumber(a.min_node)-nodeNumber(b.min_node) || a.section-b.section)
    .slice(0,10).map(v => v.id);
}
export const nodeNumber = (node: string) => Number(node.slice(1));
export const batchSizes = [0,20,25,25,25,25,25,25,25,25,25,25,'REST',0,0] as const;
export function pickBatch(vocab: Vocab[], state: State): string[] {
  const size = batchSizes[state.day];
  const earlier = new Set(Object.entries(state.batches).filter(([day]) => Number(day)<state.day).flatMap(([,ids]) => ids));
  const candidates = vocab.filter(v => state.cards[`vocab:${v.id}`]?.fsrs === null && (state.day===12 || (!earlier.has(v.id) && nodeNumber(v.min_node)<=nodeNumber(state.current_node))));
  const ordered: string[] = [];
  for (let node=0;node<=9;node++) {
    const sections = [1,2,3,4,5].map(section => candidates.filter(v => nodeNumber(v.min_node)===node && v.section===section));
    while (sections.some(s => s.length)) for (const section of sections) { const item = section.shift(); if (item) ordered.push(item.id); }
  }
  return size === 'REST' ? ordered : ordered.slice(0,size);
}
const distinct = (ids: string[]) => [...new Set(ids)];
export function deckAQueue(data: Data, gaps: Gap[], now = new Date()) {
  const gapIds = gaps.filter(g => !g.resolved && g.type==='vocab').map(g => g.target_id);
  const rated = data.vocab.filter(v => due(data.state.cards[`vocab:${v.id}`]?.fsrs ?? null,now)).sort((a,b) => new Date(data.state.cards[`vocab:${a.id}`].fsrs!.due).getTime()-new Date(data.state.cards[`vocab:${b.id}`].fsrs!.due).getTime()).map(v => v.id);
  const batch = (data.state.batches[data.state.day] ?? []).filter(id => !data.state.cards[`vocab:${id}`]?.fsrs);
  return distinct([...gapIds,...rated,...batch]).filter(id => gapIds.includes(id) || !completedToday(data.state.cards[`vocab:${id}`],now));
}
export interface Filter { mode: 'All'|'B1'|'B2'; node: string|null }
export function filteredTemplates(templates: Template[], current: string, filter: Filter) { return templates.filter(t => nodeNumber(t.node)<=nodeNumber(current) && (filter.mode==='All' || t.mode===filter.mode) && (!filter.node || t.node===filter.node)); }
export function deckBQueue(templates: Template[], state: State, gaps: Gap[], now = new Date()) {
  const rules = distinct(templates.filter(t => nodeNumber(t.node)<=nodeNumber(state.current_node)).map(t => t.rule_id));
  const gapIds = gaps.filter(g => !g.resolved && g.type==='grammar' && rules.includes(g.target_id)).map(g => g.target_id);
  const current = rules.filter(r => templates.find(t => t.rule_id===r)!.node===state.current_node);
  const earlier = rules.filter(r => nodeNumber(templates.find(t => t.rule_id===r)!.node)<nodeNumber(state.current_node) && due(state.cards[`grammar:${r}`]?.fsrs ?? null,now));
  return distinct([...gapIds,...current,...earlier]).filter(r => gapIds.includes(r) || !completedToday(state.cards[`grammar:${r}`],now));
}
export function practiceRules(templates: Template[], state: State, all = false) {
  const rules = distinct(templates.filter(t => all || state.current_node==='L9' || t.node===state.current_node).map(t => t.rule_id));
  if (all || state.current_node==='L9') rules.sort((a,b) => (state.cards[`grammar:${a}`]?.fsrs ? new Date(state.cards[`grammar:${a}`].fsrs!.due).getTime() : -Infinity)-(state.cards[`grammar:${b}`]?.fsrs ? new Date(state.cards[`grammar:${b}`].fsrs!.due).getTime() : -Infinity));
  return rules;
}
export function chooseCloze(items: Cloze[], seen: string[]) {
  const chosen = items.find(c => !seen.includes(c.id)) ?? items.find(c => c.id === seen.find(id => items.some(c => c.id===id))) ?? items[0];
  if (!chosen) return null;
  return {cloze:chosen,seen:[...seen.filter(id => id!==chosen.id),chosen.id]};
}
