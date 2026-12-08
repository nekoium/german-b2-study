import type { Celebration } from '../engine/rewards.ts';
export default function ReviewCelebration({celebration,deck,animate=true}:{celebration:Celebration;deck:'A'|'B';animate?:boolean}) {
  return <div className={`review-celebration celebration-${celebration.kind}${animate?' animate':''}`} role="status">
    <svg viewBox="0 0 64 48" width="52" height="40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {celebration.kind==='target'?<><g className="celebration-target"><circle cx="42" cy="24" r="17"/><circle cx="42" cy="24" r="10"/><circle cx="42" cy="24" r="3"/></g><g className="celebration-arrow"><path d="M5 6 42 24M35 23l7 1-4-6M5 6l1 7 6-3"/></g></>:celebration.kind==='katana'?<><path d="m15 37 5 5m-3-8 8 8m-5-5 29-29c-2 10-12 21-25 33M12 45l8-8"/><path className="celebration-slash" d="M9 9c10 6 27 18 44 29"/></>:<g className="celebration-fist"><path d="M25 45V30l-7-9c-2-3 2-6 4-3l4 4V9c0-4 6-4 6 0v9-12c0-4 6-4 6 0v12-9c0-4 6-4 6 0v11-6c0-4 6-4 6 0v13l-7 8v10M26 22l12 1 5 7M32 12v5m6-5v5m6-3v5"/></g>}
    </svg>
    <div><p>{celebration.sentence}</p>{celebration.combo>0&&<span className="combo-count">{celebration.combo} in a row{deck==='A'?' without hints':''}</span>}</div>
  </div>;
}
