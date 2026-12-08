import type { SessionSnapshot } from './engine/session.ts';

export type Deck = 'A'|'B';
export interface PendingSave { route: string; body: unknown }
interface StoredStudy {
  version: 1;
  active: 'home'|Deck;
  sessions: Partial<Record<Deck,SessionSnapshot>>;
  pending: PendingSave[];
}
const key='german-b2-study-v1';
const empty=():StoredStudy=>({version:1,active:'home',sessions:{},pending:[]});
let notice='';
function read(): StoredStudy {
  if (typeof localStorage==='undefined') return empty();
  try {
    const raw=localStorage.getItem(key);
    if (!raw) return empty();
    const value=JSON.parse(raw);
    if (value.version!==1 || !['home','A','B'].includes(value.active) || !value.sessions || !Array.isArray(value.pending) || value.pending.some((p:PendingSave)=>!['review','review/history','batch','session'].includes(p.route) || !p.body || typeof p.body!=='object' || typeof (p.body as Record<string,unknown>).request_id!=='string')) throw Error('Incompatible saved session');
    return value;
  } catch {
    notice='The saved browser session could not be read. Your server learning records are unchanged.';
    return empty();
  }
}
let phase:'active'|'draining'|'passive'='passive';
export const studyActive=()=>phase==='active';
export const studyOwned=()=>phase!=='passive';
export function setStudyPhase(next:typeof phase) { phase=next; }
export function requireStudyActive() { if (!studyActive()) throw Error('Study moved to another tab. Resume here before making changes.'); }
export const study=read();
export const studyNotice=()=>notice;
export function persistStudy() {
  if (phase==='passive') throw Error('This tab does not own the study session.');
  if (typeof localStorage!=='undefined') localStorage.setItem(key,JSON.stringify(study));
}
export function saveSession(deck:Deck,snapshot:SessionSnapshot) {
  requireStudyActive();
  study.sessions[deck]=snapshot;
  persistStudy();
}
export function discardSession(deck:Deck) {
  requireStudyActive();
  delete study.sessions[deck];
  persistStudy();
}
export function setActive(active:StoredStudy['active']) {
  requireStudyActive();
  study.active=active;
  persistStudy();
}
// Re-read after acquiring the browser lock: another tab may have saved meanwhile.
export function reloadStudy() {
  requireStudyActive();
  const value=read();
  study.active=value.active;
  study.sessions=value.sessions;
  study.pending.splice(0,study.pending.length,...value.pending);
}
