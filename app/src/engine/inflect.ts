import type { Vocab, Slot, Picked, Template } from '../types.ts';
export const ARTICLES: Record<string,Record<string,Record<string,string>>> = {
  der: { def:{nom:'der',acc:'den',dat:'dem',gen:'des'}, indef:{nom:'ein',acc:'einen',dat:'einem'}, neg:{nom:'kein',acc:'keinen',dat:'keinem'}, rel:{nom:'der',acc:'den',dat:'dem',gen:'dessen'}, adj_def:{nom:'e',acc:'en',dat:'en'}, adj_indef:{nom:'er',acc:'en',dat:'en'}, adj_zero:{nom:'er',acc:'en',dat:'em'} },
  die: { def:{nom:'die',acc:'die',dat:'der',gen:'der'}, indef:{nom:'eine',acc:'eine',dat:'einer'}, neg:{nom:'keine',acc:'keine',dat:'keiner'}, rel:{nom:'die',acc:'die',dat:'der',gen:'deren'}, adj_def:{nom:'e',acc:'e',dat:'en'}, adj_indef:{nom:'e',acc:'e',dat:'en'}, adj_zero:{nom:'e',acc:'e',dat:'er'} },
  das: { def:{nom:'das',acc:'das',dat:'dem',gen:'des'}, indef:{nom:'ein',acc:'ein',dat:'einem'}, neg:{nom:'kein',acc:'kein',dat:'keinem'}, rel:{nom:'das',acc:'das',dat:'dem',gen:'dessen'}, adj_def:{nom:'e',acc:'e',dat:'en'}, adj_indef:{nom:'es',acc:'es',dat:'en'}, adj_zero:{nom:'es',acc:'es',dat:'em'} },
};
export function genitiveNoun(noun: Vocab) {
  if (noun.gender === 'die') return noun.lemma;
  if (noun.n_declension) return `${noun.lemma}n`;
  if (/[sßxz]$/.test(noun.lemma)) return `${noun.lemma}es`;
  if (noun.lemma.length <= 5) return `${noun.lemma}es`;
  return `${noun.lemma}s`;
}
export function dativPluralNoun(noun: Vocab) {
  if (!noun.plural) return noun.lemma;
  if (noun.plural.endsWith('n') || noun.plural.endsWith('s')) return noun.plural;
  return `${noun.plural}n`;
}
export function inflectNoun(noun: Vocab, form: string): string {
  const g = noun.gender ?? 'das', a = ARTICLES[g];
  const nForm = (c: string) => noun.n_declension && c !== 'nom' ? `${noun.lemma}n` : noun.lemma;
  if (form === 'lemma') return noun.lemma;
  if (form === 'gender') return g;
  if (form === 'gen_ending') return genitiveNoun(noun).slice(noun.lemma.length) ? `-${genitiveNoun(noun).slice(noun.lemma.length)}` : 'ohne Endung';
  if (form === 'pl') return noun.plural ?? noun.lemma;
  if (form === 'pl_def_nom') return `die ${noun.plural ?? noun.lemma}`;
  if (form === 'pl_def_dat') return `den ${dativPluralNoun(noun)}`;
  if (form === 'bare_nom') return noun.lemma;
  if (form === 'bare_dat') return nForm('dat');
  if (form === 'bare_gen') return genitiveNoun(noun);
  const [kind,kase] = form.split('_');
  if (form.startsWith('art_')) { const [,artKind,artCase] = form.split('_'); return a[artKind][artCase]; }
  if (kind === 'rel') return a.rel[kase];
  if (kind === 'def' || kind === 'indef' || kind === 'neg') return `${a[kind][kase]} ${kase === 'gen' ? genitiveNoun(noun) : nForm(kase)}`;
  throw new Error(`Unknown noun form: ${form}`);
}
export function inflectAdj(adj: Vocab, form: string, refNoun?: Picked|null) {
  if (form === 'pred') return adj.lemma;
  const stem = adj.lemma.endsWith('el') ? `${adj.lemma.slice(0,-2)}l` : adj.lemma;
  if (form === 'comp') return `${stem}er`;
  const [detType,kase] = form.split('_');
  const g = refNoun && !('fixed' in refNoun) ? refNoun.gender ?? 'das' : 'das';
  const ending = ARTICLES[g][`adj_${detType}`]?.[kase];
  if (!ending) throw new Error(`Unknown adj form: ${form}`);
  return `${stem}${ending}`;
}
export function inflectVerb(verb: Vocab, form: string): string {
  const bareInf = verb.lemma.replace(/^sich\s+/,''), isRefl = verb.lemma.startsWith('sich '), sep = verb.separable_prefix;
  const p3Finite = verb.pres_3sg!.replace(/\s+sich$/,'').split(/\s+/)[0];
  if (form === 'inf') return bareInf;
  if (form === 'p2') return verb.partizip2!;
  if (form === 'aux_1sg') return verb.aux === 'sein' ? 'bin' : 'habe';
  if (form === 'aux_3sg') return verb.aux === 'sein' ? 'ist' : 'hat';
  if (form === 'zu_inf') {
    if (bareInf === 'ernst nehmen') return 'ernst zu nehmen';
    if (sep) return `${sep}zu${bareInf.slice(sep.length)}`;
    return `zu ${bareInf}`;
  }
  if (form === 'pres_3sg_stem') return p3Finite;
  if (form === 'pres_3sg_full') return verb.pres_3sg!;
  if (form === 'pres_end_3sg') { const base = sep ? `${sep}${p3Finite}` : p3Finite; return isRefl ? `sich ${base}` : base; }
  if (form === 'pres_1sg_stem') {
    const stem = (sep ? bareInf.slice(sep.length) : bareInf).replace(/(?:en|n)$/,'');
    return stem.endsWith('el') ? `${stem.slice(0,-2)}le` : `${stem}e`;
  }
  if (form === 'pres_1pl_stem') return sep ? bareInf.slice(sep.length) : bareInf;
  if (form === 'sep') return sep ?? '';
  throw new Error(`Unknown verb form: ${form}`);
}
export function pickCompatibleItems(slotDef: Slot, vocab: Vocab[], node: string): Picked[] {
  if (slotDef.fixed_options) return slotDef.fixed_options.map(fixed => ({fixed}));
  return vocab.filter(v => {
    if (slotDef.pos && v.pos !== slotDef.pos) return false;
    if (Number(v.min_node.slice(1)) > Number(node.slice(1))) return false;
    if (slotDef.tags && !slotDef.tags.every(t => v.tags.includes(t))) return false;
    if (slotDef.no_sep && v.separable_prefix) return false;
    if (slotDef.only_sep && !v.separable_prefix) return false;
    if (slotDef.exclude_ids?.includes(v.id)) return false;
    if (slotDef.include_ids && !slotDef.include_ids.includes(v.id)) return false;
    return true;
  });
}
export function resolvePlaceholders(str: string, picked: Record<string,Picked>, template: Template) {
  const replaced = str.replace(/\{([A-Za-z0-9]+)(?:_([A-Za-z0-9_]+))?(?::([A-Za-z0-9]+))?\}/g,(match,slotName: string,form: string,refSlot: string) => {
    const val = picked[slotName];
    if (!val) throw new Error(`Missing picked slot ${slotName} in ${template.id}`);
    if ('fixed' in val) {
      if (form!=='cue') return val.fixed;
      const cue=template.fixed_cues?.[val.fixed];
      if (cue===undefined) throw new Error(`Missing fixed cue for ${slotName} in ${template.id}`);
      return cue;
    }
    if (!form) return val.lemma;
    if (val.pos === 'noun') return inflectNoun(val,form);
    if (val.pos === 'verb') return inflectVerb(val,form);
    if (val.pos === 'adj') return inflectAdj(val,form,refSlot ? picked[refSlot] : null);
    if (val.pos === 'adv' || val.pos === 'redemittel') return val.lemma;
    throw new Error(`Unhandled placeholder ${match} in ${template.id}`);
  });
  return replaced.replace(/ {2,}/g,' ').replace(/ ([.,!?;:])(?!\.)/g,'$1').trim();
}
