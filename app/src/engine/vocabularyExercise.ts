import type { Cloze, Vocab } from '../types.ts';
import { grade } from './grade.ts';
import { dativPluralNoun, inflectNoun } from './inflect.ts';

const determiner=/^((?:der|die|das|den|dem|des|(?:ein|kein|mein|dein|sein|ihr|unser|euer)(?:e|en|em|er|es)?|dies(?:e|en|em|er|es)|jen(?:e|en|em|er|es))\s+)(?=\S)/i;
function lexicalAnswer(answer:string,vocab?:Vocab) {
  if (vocab && vocab.pos!=='redemittel' && answer.toLocaleLowerCase('de').startsWith(vocab.lemma.toLocaleLowerCase('de')+' ')) return answer;
  const remainder=answer.replace(determiner,'');
  if (!vocab || vocab.pos==='redemittel') return remainder;
  const forms=[vocab.lemma];
  if (vocab.pos==='noun' && !vocab.lemma.includes(' ')) forms.push(vocab.plural??vocab.lemma,inflectNoun(vocab,'bare_dat'),inflectNoun(vocab,'bare_gen'),dativPluralNoun(vocab));
  if (vocab.pos==='adj') forms.push(...['e','en','em','er','es'].map(ending=>vocab.lemma+ending));
  if (vocab.pos==='verb') forms.push(vocab.pres_3sg??vocab.lemma,vocab.partizip2??vocab.lemma,vocab.lemma.replace(/^sich\s+/,''));
  let start=remainder.length;
  for (const form of forms) {
    const index=remainder.toLocaleLowerCase('de').indexOf(form.toLocaleLowerCase('de'));
    if (index>=0 && (index===0 || !/\p{L}/u.test(remainder[index-1])) && !/\p{L}/u.test(remainder[index+form.length]??'')) start=Math.min(start,index);
  }
  if (start===remainder.length) return remainder;
  // A reflexive pronoun is part of the learned verb, not preceding scaffolding.
  if (vocab.lemma.startsWith('sich ')) {
    const prefix=remainder.slice(0,start),reflexive=prefix.match(/(?:^|\s)(mich|dich|sich|uns|euch)\s+$/i);
    if (reflexive) start=prefix.lastIndexOf(reflexive[1]);
  }
  return remainder.slice(start);
}
export function vocabularyExercise(cloze:Cloze,vocab?:Vocab) {
  const expected=cloze.answers.map(answer=>lexicalAnswer(answer,vocab)),parts=cloze.sentence_masked.split('_____');
  const prompt=parts.map((text,index)=>index<expected.length ? text+cloze.answers[index].slice(0,cloze.answers[index].length-expected[index].length)+'_____' : text).join('');
  return {prompt,expected};
}
export function gradeVocabulary(input:string[],cloze:Cloze,vocab?:Vocab) {
  return grade(input,vocabularyExercise(cloze,vocab).expected);
}
export function vocabularySubmission(input:string[],hintStage:number,cloze:Cloze,vocab?:Vocab) {
  if (input.every(value=>!value.trim()) && hintStage<2) return {hintStage:hintStage+1,result:null};
  return {hintStage,result:gradeVocabulary(input,cloze,vocab)};
}
