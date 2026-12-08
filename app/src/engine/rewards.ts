export type CelebrationKind='target'|'katana'|'fist';
export interface RewardState { combo:number; failures:Record<string,number>; previous:Partial<Record<CelebrationKind,string>> }
export interface Celebration { kind:CelebrationKind; sentence:string; combo:number }
export const emptyRewards=():RewardState=>({combo:0,failures:{},previous:{}});
const sentences:Record<CelebrationKind,readonly string[]>={
  target:['You found the words on your own.','That answer came straight from memory.','You trusted your memory and got it right.','Your practice is paying off.'],
  katana:['You have cleared this expression for today.','Your recall has earned this expression a rest.','This expression is ready to leave today’s queue.','You can let this expression rest until next time.'],
  fist:['You kept trying and found your way through.','Your persistence turned this one around.','You stayed with it and made progress.','You worked through the difficulty and got there.']
};
const grammarTargetSentences=['You used the structure correctly.','That sentence came together well.','You are making progress with this structure.','You put the grammar into practice successfully.'];
export function rewardForReview(state:RewardState,{key,pass,hinted,overridden=false,complete,firstEncounter=false}:{key:string;pass:boolean;hinted:boolean;overridden?:boolean;complete:boolean;firstEncounter?:boolean},random=Math.random) {
  const next=structuredClone(state),failures=next.failures[key]??0;
  if (!pass) {next.combo=0;next.failures[key]=firstEncounter?failures:failures+1;return {state:next,celebration:null};}
  next.failures[key]=0;
  const grammar=key.startsWith('grammar:'),unaided=!hinted&&!overridden;
  next.combo=grammar||unaided?next.combo+1:0;
  const kind:CelebrationKind|undefined=complete?'katana':failures>=1?'fist':next.combo>0?'target':undefined;
  if (!kind) return {state:next,celebration:null};
  const pool=grammar&&kind==='target'?grammarTargetSentences:sentences[kind];
  const options=pool.filter(sentence=>sentence!==next.previous[kind]);
  const sentence=options[Math.min(options.length-1,Math.floor(random()*options.length))];
  next.previous[kind]=sentence;
  return {state:next,celebration:{kind,sentence,combo:next.combo}};
}
