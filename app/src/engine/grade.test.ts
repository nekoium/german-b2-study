import { describe, expect, it } from 'vitest';
import { diff, expectedInContext, grade, normalize } from './grade.ts';
describe('grading and LCS',() => {
  it('normalizes NFC, surrounding whitespace, double spaces and trailing punctuation',() => {
    expect(normalize('  a\u0308  ist  da.!?…')).toBe('ä ist da');
    expect(grade(['  Ich  plane. '],['Ich plane'])).toBe(true);
  });
  it('preserves case, commas, inner punctuation, and ß',() => {
    expect(grade(['plan'],['Plan'])).toBe(false);
    expect(grade(['Strasse'],['Straße'])).toBe(false);
    expect(grade(['Ich weiß dass'],['Ich weiß, dass'])).toBe(false);
    expect(grade(['ab'],['a-b'])).toBe(false);
    expect(grade(['a'],['a','b'])).toBe(false);
  });
  it('capitalizes grammar blanks only at rendered sentence starts and shares corrected diff expectations',() => {
    const prompt='  \n_____ ist im Alltag sehr zentral.',expected=['die Zeit'];
    expect(grade(['Die Zeit'],expected,prompt)).toBe(true);
    expect(grade(['die Zeit'],expected,prompt)).toBe(false);
    expect(grade(['Die zeit'],expected,prompt)).toBe(false);
    const contextual=expectedInContext(expected,prompt);
    expect(contextual).toEqual(['Die Zeit']);
    expect(diff('Die Zeit',contextual[0]).typed.every(part=>!part.changed)).toBe(true);
    expect(expected).toEqual(['die Zeit']);
    expect(grade(['die Zeit'],expected,'Ich nutze _____.')).toBe(true);
    expect(grade(['Die Zeit'],expected,'Ich nutze _____.')).toBe(false);
    expect(grade(['Die Zeit'],expected)).toBe(false);
    expect(grade(['Ich','plane'],['ich','plane'],'_____ _____.')).toBe(true);
    for (const boundary of ['.','!','?','…']) {
      expect(grade(['ich','Die Zeit'],['ich','die Zeit'],`Heute plane _____. Danach bin ich da${boundary}  „_____ ist wichtig.“`)).toBe(true);
    }
    expect(grade(['ich','Die Zeit'],['ich','die Zeit'],'Heute plane _____, dann nutze ich _____.')).toBe(false);
  });
  it('diffs single tokens by character',() => {
    const result=diff('Hausx','Maus');
    expect(result.separator).toBe('');
    expect(result.typed.filter(p => p.changed).map(p => p.text).join('')).toBe('Hx');
    expect(result.expected.filter(p => p.changed).map(p => p.text).join('')).toBe('M');
  });
  it('diffs sentences by token using LCS',() => {
    const result=diff('Ich plane viel Zeit','Ich brauche Zeit');
    expect(result.separator).toBe(' ');
    expect(result.typed.filter(p => p.changed).map(p => p.text)).toEqual(['plane','viel']);
    expect(result.expected.filter(p => p.changed).map(p => p.text)).toEqual(['brauche']);
    expect(result.expected.filter(p => !p.changed).map(p => p.text)).toEqual(['Ich','Zeit']);
  });
});
