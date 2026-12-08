import type { Instance, Picked, Template, Vocab } from '../types.ts';
import { pickCompatibleItems, resolvePlaceholders } from './inflect.ts';
export function instantiate(template: Template, vocab: Vocab[], offset?: number): Instance|null {
  try {
    const picked: Record<string,Picked> = {}, used = new Set<string>();
    for (const [name,slot] of Object.entries(template.slots ?? {})) {
      const pool = pickCompatibleItems(slot,vocab,template.node);
      if (!pool.length) return null;
      let chosen: Picked;
      if (offset !== undefined) {
        chosen = pool[offset % pool.length];
        if (chosen.id && used.has(chosen.id)) chosen = pool.find(v => !v.id || !used.has(v.id)) ?? chosen;
      } else {
        const available = pool.filter(v => !v.id || !used.has(v.id));
        if (!available.length) return null;
        chosen = available[Math.floor(Math.random()*available.length)];
      }
      if (chosen.id) used.add(chosen.id);
      picked[name] = chosen;
    }
    const prompt = resolvePlaceholders(template.prompt_template,picked,template);
    const cues = resolvePlaceholders(template.cues_template,picked,template);
    const answer = resolvePlaceholders(template.answer_builder,picked,template);
    let blanks = [answer];
    if (template.mode === 'B1') {
      const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const segs = prompt.replace(/\s*\([^)]*\)/g,'').split('_____');
      const re = new RegExp('^'+segs.map(s => esc(s.trim())).join('\\s*(.+?)\\s*')+'$');
      blanks = answer.match(re)?.slice(1) ?? [];
      if (!blanks.length || blanks.some(s => !s.trim())) return null;
    }
    return {template,prompt,cues,answer,blanks,picked};
  } catch { return null; }
}
export function drawInstance(templates: Template[], vocab: Vocab[], previous?: Instance): Instance|null {
  const options = templates.map(t => instantiate(t,vocab)).filter((v): v is Instance => v !== null);
  const different = options.filter(v => v.template.id !== previous?.template.id);
  const pool = different.length ? different : options;
  return pool.length ? pool[Math.floor(Math.random()*pool.length)] : null;
}
