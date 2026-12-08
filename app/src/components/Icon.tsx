import type { CSSProperties } from 'react';

export default function Icon({name, size=18, style}: {name:'book'|'home'|'cards'|'grammar'|'arrow'|'chevron'|'menu'|'clock'|'close'|'copy'|'check';size?:number;style?:CSSProperties}) {
  const paths = {
    book: <><path d="M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4z"/><path d="M13 7a3 3 0 0 1 3-3h4v15h-3a4 4 0 0 0-4 2"/></>,
    home: <><path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/></>,
    cards: <><rect x="5" y="7" width="15" height="14" rx="2"/><path d="M16 3H4a2 2 0 0 0-2 2v12M9 12h7M9 16h4"/></>,
    grammar: <><path d="M4 5h16M12 5v15M8 20h8M4 9V5M20 9V5"/></>,
    arrow: <><path d="M4 12h16m-6-6 6 6-6 6"/></>,
    chevron: <path d="m9 5 7 7-7 7"/>,
    menu: <><path d="M4 5h16v14H4zM10 5v14M6 9h1M6 12h1"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    close: <path d="m6 6 12 12M6 18 18 6"/>,
    copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{paths[name]}</svg>;
}
