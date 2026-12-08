import type { Data } from '../types.ts';
import Drill from './Drill.tsx';
export default function DeckB({data,end}:{data:Data;end:()=>void}) { return <Drill data={data} deck="B" end={end} />; }
