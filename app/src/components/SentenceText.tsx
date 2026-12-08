import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { sentenceMeaningParts, type MeaningPart } from '../engine/sentenceMeanings.ts';

export default function SentenceText({ text, onHint, renderBlank }: {
  text: string; onHint?: () => void; renderBlank?: (index: number) => ReactNode;
}) {
  const id = useId(), parts = useMemo(() => sentenceMeaningParts(text), [text]);
  const [open, setOpen] = useState<{ text: string; part: MeaningPart; trigger: HTMLElement; left: number; top: number } | null>(null);
  const pendingHover = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = open?.text === text ? open : null;
  function cancelHover() {
    if (pendingHover.current !== null) clearTimeout(pendingHover.current);
    pendingHover.current = null;
  }
  function dismiss() {
    cancelHover();
    setOpen(null);
  }
  function show(part: MeaningPart, trigger: HTMLElement) {
    cancelHover();
    const bounds = trigger.getBoundingClientRect();
    setOpen({ text, part, trigger, left: Math.max(16, Math.min(bounds.left, innerWidth - 276)), top: Math.max(8, Math.min(bounds.bottom + 6, innerHeight - 100)) });
    onHint?.();
  }
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !current?.trigger.contains(event.target)) dismiss(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      cancelHover();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [current, text]);
  let blank = 0;
  return <>{parts.map((part, index) => {
    if (part.blank) return <Fragment key={index}>{renderBlank ? renderBlank(blank++) : part.text}</Fragment>;
    if (!part.meaning) return part.text;
    const active = current?.part.group === part.group;
    return <span key={index} className="sentence-meaning" tabIndex={0} data-lemma={part.lemma} data-group={part.group}
      data-active={active || undefined} aria-describedby={active ? id : undefined}
      onPointerEnter={event => {
        if (event.pointerType === 'touch') return;
        cancelHover();
        const trigger = event.currentTarget;
        pendingHover.current = setTimeout(() => show(part, trigger), 500);
      }}
      onPointerLeave={event => { if (event.pointerType !== 'touch') dismiss(); }}
      onFocus={event => show(part, event.currentTarget)} onBlur={dismiss}
      onPointerDown={event => {
        if (event.pointerType !== 'touch') return;
        event.preventDefault();
        if (current?.trigger === event.currentTarget) dismiss(); else show(part, event.currentTarget);
      }}>{part.text}</span>;
  })}{current && <span id={id} role="tooltip" className="meaning-bubble" style={{ left: current.left, top: current.top }}>
    <span className="meaning-lemma" lang="de">{current.part.lemma}</span>{current.part.meaning}
  </span>}</>;
}
