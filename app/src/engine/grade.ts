export function normalize(s: string) { return s.normalize('NFC').trim().replace(/\s+/g,' ').replace(/[.!?…]+$/,''); }
export function expectedInContext(expected:string[],prompt?:string) {
  if (prompt===undefined) return expected;
  const parts=prompt.split('_____');let prefix='';
  return expected.map((answer,index)=>{
    prefix+=parts[index]??'';
    const contextual=/(?:^|[.!?…])[\s„“"‚‘'»«(\[]*$/u.test(prefix)?answer.replace(/\S/u,char=>char.toLocaleUpperCase('de')):answer;
    prefix+=contextual;
    return contextual;
  });
}
export function grade(typed: string[], expected: string[],prompt?:string) {
  const contextual=expectedInContext(expected,prompt);
  return typed.length === contextual.length && typed.every((s,i) => normalize(s) === normalize(contextual[i]));
}
export interface DiffPart { text: string; changed: boolean }
export function diff(typed: string, expected: string): { typed: DiffPart[]; expected: DiffPart[]; separator: string } {
  const a = normalize(typed), b = normalize(expected);
  const chars = !a.includes(' ') && !b.includes(' ');
  const x = chars ? Array.from(a) : a.split(' '), y = chars ? Array.from(b) : b.split(' ');
  const table = Array.from({length:x.length+1},() => new Array<number>(y.length+1).fill(0));
  for (let i=x.length-1;i>=0;i--) for (let j=y.length-1;j>=0;j--) table[i][j] = x[i] === y[j] ? 1+table[i+1][j+1] : Math.max(table[i+1][j],table[i][j+1]);
  const left: DiffPart[] = [], right: DiffPart[] = [];
  let i=0,j=0;
  while (i<x.length || j<y.length) {
    if (i<x.length && j<y.length && x[i] === y[j]) { left.push({text:x[i++],changed:false}); right.push({text:y[j++],changed:false}); }
    else if (i<x.length && (j===y.length || table[i+1][j]>=table[i][j+1])) left.push({text:x[i++],changed:true});
    else right.push({text:y[j++],changed:true});
  }
  return {typed:left,expected:right,separator:chars ? '' : ' '};
}
