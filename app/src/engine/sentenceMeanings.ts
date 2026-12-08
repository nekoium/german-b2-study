import dictionary from '../../../data/hover-dictionary.json' with { type: 'json' };

const entries: Record<string, string[]> = dictionary.entries;
const surfaces: Record<string, string> = dictionary.surfaceToLemma;
const phrases = Object.entries(dictionary.phrases)
  .map(([phrase, lemma]) => ({ words: phrase.split(' '), lemma }))
  .sort((a, b) => b.words.length - a.words.length);
const separable = new Map(dictionary.separable.map(rule => [`${rule.stem}|${rule.prefix}`, rule.lemma]));
const separableStems = new Map<string, Set<string>>();
for (const rule of dictionary.separable) {
  if (!separableStems.has(rule.stem)) separableStems.set(rule.stem, new Set());
  separableStems.get(rule.stem)!.add(rule.lemma);
}
const clauseBoundary = /[.!?;:,–—]/u;
const coordinating = new Set(['und', 'oder', 'aber', 'sondern']);

export function lookupToken(token: string): { lemma: string; meanings: string[] } | null {
  for (const surface of [token, token.toLocaleLowerCase('de')]) {
    if (Object.hasOwn(entries, surface)) return { lemma: surface, meanings: entries[surface] };
    if (Object.hasOwn(surfaces, surface)) {
      const lemma = surfaces[surface];
      return { lemma, meanings: entries[lemma] };
    }
  }
  return null;
}

export interface MeaningPart { text: string; meaning?: string; lemma?: string; group?: number; blank?: boolean }
interface Token { text: string; lower: string; start: number; end: number }

// Only visible text enters this matcher; it never receives a card ID or its answers.
export function sentenceMeaningParts(text: string): MeaningPart[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(/_____|(?:(?!_____)\S)+/gu)) {
    const raw = match[0];
    const leading = raw.match(/^[„“"‚’'‘(\[«]+/u)?.[0].length ?? 0;
    const word = raw.slice(leading).replace(/[.,!?;:„“"”‚’'’)\]»…]+$/u, '');
    if (!word) continue;
    // Slash-separated grammar cues retain their separator and resolve each visible word.
    const pieces = word.includes('/') && !lookupToken(word) ? [...word.matchAll(/[^/]+/gu)] : [{ 0: word, index: 0 }];
    for (const piece of pieces) {
      const start = match.index + leading + piece.index;
      tokens.push({ text: piece[0], lower: piece[0].toLocaleLowerCase('de'), start, end: start + piece[0].length });
    }
  }
  const annotations = new Map<number, { lemma: string; group: number; end: number }>();
  for (let index = 0; index < tokens.length; index++) {
    if (annotations.has(index)) continue;
    for (const { words, lemma } of phrases) {
      const end = index + words.length - 1;
      if (end >= tokens.length || words.some((word, offset) => tokens[index + offset].lower !== word)) continue;
      if (tokens.slice(index, end).some((token, offset) => !/^\s+$/u.test(text.slice(token.end, tokens[index + offset + 1].start)))) continue;
      for (let part = index; part <= end; part++) annotations.set(part, { lemma, group: tokens[index].start, end });
      break;
    }
  }
  for (let prefix = 1; prefix < tokens.length; prefix++) {
    if (annotations.has(prefix)) continue;
    const token = tokens[prefix], next = tokens[prefix + 1];
    const atBoundary = !next || clauseBoundary.test(text.slice(token.end, next.start)) || next.text === '_____' || coordinating.has(next.lower);
    if (!atBoundary) continue;
    for (let stem = prefix - 1; stem >= 0; stem--) {
      if (clauseBoundary.test(text.slice(tokens[stem].end, token.start))) break;
      if (annotations.has(stem)) continue;
      const lemma = separable.get(`${tokens[stem].lower}|${token.lower}`);
      if (!lemma) continue;
      annotations.set(stem, { lemma, group: tokens[stem].start, end: stem });
      annotations.set(prefix, { lemma, group: tokens[stem].start, end: prefix });
      break;
    }
  }
  const parts: MeaningPart[] = [];
  const plain = (value: string) => {
    if (!value) return;
    const previous = parts.at(-1);
    if (previous && !previous.meaning && !previous.blank) previous.text += value;
    else parts.push({ text: value });
  };
  let cursor = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    plain(text.slice(cursor, token.start));
    if (token.text === '_____') {
      parts.push({ text: token.text, blank: true });
      cursor = token.end;
      continue;
    }
    const annotation = annotations.get(index), fallback = lookupToken(token.text);
    let lemma = annotation?.lemma ?? fallback?.lemma;
    // An ambiguous surface alias must not reveal a separated prefix hidden in a blank.
    if (!annotation && lemma && separableStems.get(token.lower)?.has(lemma) && tokens.some(blank =>
      blank.text === '_____' && !clauseBoundary.test(text.slice(Math.min(token.end, blank.end), Math.max(token.start, blank.start)))
    )) lemma = undefined;
    const end = annotation?.end ?? index;
    const visible = text.slice(token.start, tokens[end].end);
    if (lemma) parts.push({ text: visible, lemma, meaning: entries[lemma].join('; '), group: annotation?.group ?? token.start });
    else plain(visible);
    cursor = tokens[end].end;
    index = end;
  }
  plain(text.slice(cursor));
  return parts;
}
