import { diff, expectedInContext, grade } from '../engine/grade.ts';
export default function Diff({typed,expected,prompt}: {typed:string[];expected:string[];prompt?:string}) {
  expected=expectedInContext(expected,prompt);
  if (grade(typed,expected)) return <div className="diff" aria-live="polite">{expected.map((text,i) => <p className="correct" key={i}>{text}</p>)}</div>;
  return <div className="diff" aria-live="polite">{expected.map((text,i) => {
    const parts=diff(typed[i] ?? '',text);
    return <div key={i}><p aria-label="Your answer">{parts.typed.map((p,j) => <span className={p.changed?'wrong':''} key={j}>{j>0?parts.separator:''}{p.text}</span>)}</p><p aria-label="Expected answer">{parts.expected.map((p,j) => <span className={p.changed?'correct':''} key={j}>{j>0?parts.separator:''}{p.text}</span>)}</p></div>;
  })}</div>;
}
