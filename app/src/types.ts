import type { Card } from 'ts-fsrs';
export interface Vocab {
  id: string; section: number; lemma: string; pos: 'noun'|'verb'|'adj'|'adv'|'redemittel'; gloss_en: string;
  gender: 'der'|'die'|'das'|null; plural: string|null; n_declension: boolean; aux: string|null;
  partizip2: string|null; pres_3sg: string|null; separable_prefix: string|null; valency: unknown;
  min_node: string; tags: string[]; bootstrapped: boolean;
}
export interface Slot { fixed_options?: string[]; pos?: string; tags?: string[]; no_sep?: boolean; only_sep?: boolean; exclude_ids?: string[]; include_ids?: string[] }
export interface Template { id: string; rule_id: string; node: string; mode: 'B1'|'B2'; prompt_template: string; cues_template: string; slots: Record<string,Slot>; fixed_cues?: Record<string,string>; answer_builder: string }
export interface Cloze { id: string; vocab_id: string; sentence_masked: string; answers: string[]; cue: string; answer_type: string; source: unknown; legacy_answer_counts?: number[] }
export type StoredCard = Omit<Card,'due'|'last_review'> & { due: string; last_review?: string };
export interface CardState { fsrs: StoredCard|null; mastered?: boolean; bootstrapped?: boolean; seen_cloze?: string[]; [key: string]: unknown }
export interface Gap { id: string; created_at: string; type: string; target_id: string; node: string; prompt: string; error_snippet: string; correction: string; resolved: boolean; [key:string]: unknown }
export interface State { schema_version: number; day: number; current_node: string; cards: Record<string,CardState>; batches: Record<string,string[]>; session_log: Record<string,Record<'A'|'B',{ reps: number; seconds: number }>>; [key:string]: unknown }
export interface Data { reviewedTargets?:string[]; vocab: Vocab[]; cloze: Cloze[]; templates: Template[]; state: State; gaps: Gap[] }
export interface ReviewEntry { timestamp: string; card_key: string; rating: 'Again'|'Good'; overridden: boolean; latency_ms: number; deck: 'A'|'B'; item_id: string; user_input: string[]; fsrs: boolean }
export interface Review { entry: ReviewEntry; card: CardState; resolved_gap_ids: string[] }
export type Picked = Vocab | { fixed: string; id?: undefined };
export interface Instance { template: Template; prompt: string; cues: string; answer: string; blanks: string[]; picked: Record<string,Picked> }
