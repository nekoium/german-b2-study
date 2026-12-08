import { useState } from 'react';
import type { Data, Gap, Vocab } from '../types.ts';
import Icon from './Icon.tsx';
export function formCText(data: Data, gaps: Gap[], mastered: Vocab[]) {
  const rules=[...new Set(data.templates.filter(t => t.node===data.state.current_node).map(t => t.rule_id))];
  return `German B2 sprint, Form C check.
Day: ${data.state.day}. Active node: ${data.state.current_node}.
Rules in this node: ${rules.join(', ')}.
Mastered vocabulary: ${mastered.map(v => v.lemma).join(', ')}.
Unresolved gaps: ${gaps.length ? gaps.map(g => `${g.id} | ${g.type} | ${g.target_id} | ${g.error_snippet}`).join('\n') : 'none'}.
Task: the learner writes 1-3 sentences (30-60 words) on node ${data.state.current_node}.
Pass only if all 4 hold: 1 target structure hit; 2 case and valency integrity; 3 no crutch words (gut, schlecht, sehr, ich denke) where a learned B2 word fits; 4 intelligible spelling.
Write every error as a gap in data/gaps.json. Advance current_node only if all 4 pass and no unresolved grammar gap remains.`;
}
export default function FormCPanel({data,gaps,mastered}: {data:Data;gaps:Gap[];mastered:Vocab[]}) {
  const [status,setStatus]=useState('');
  const text=formCText(data,gaps,mastered);
  async function copy() { try { await navigator.clipboard.writeText(text); setStatus('Copied'); } catch { setStatus('Copy failed'); } }
  return <section className="form-c" aria-labelledby="writing-title">
    <div className="row"><h2 id="writing-title">Put it into words</h2><span className="badge">Form C</span></div>
    <p className="muted">Write a few sentences using what you’ve learned. Copy the prompt to continue with your learning agent.</p>
    <div className="writing-actions"><button onClick={() => void copy()}><Icon name={status==='Copied' ? 'check' : 'copy'} size={15}/>{status==='Copied' ? 'Copied' : 'Copy writing prompt'}</button><span className="small muted" role="status">{status==='Copied' ? 'Ready to paste into your learning agent.' : status}</span></div>
    <details className="writing-details"><summary>View writing prompt</summary><pre>{text}</pre></details>
  </section>;
}
