import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SessionTimer from './SessionTimer.tsx';

describe('optional session timer', () => {
  it.each([25,20])('starts hidden for a %i minute session', minutes => {
    const html=renderToStaticMarkup(<SessionTimer minutes={minutes}/>);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('Timer</button>');
    expect(html).not.toContain('role="timer"');
    expect(html).not.toContain('type="number"');
    expect(html).not.toContain('Start timer');
  });
});
