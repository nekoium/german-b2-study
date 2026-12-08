import hints from '../../../data/german-hints.json' with { type: 'json' };
import type { Cloze } from '../types.ts';

export function germanHint(cloze: Cloze): string {
  const hint = hints[cloze.vocab_id as keyof typeof hints];
  if (!hint) throw new Error(`German meaning hint missing: ${cloze.id}`);
  return hint;
}
