import { promises as fs } from 'node:fs';
import http, { type Server } from 'node:http';
import path from 'node:path';
import { expect, it } from 'vitest';
import { createApp } from './index.ts';
import { germanHint } from '../src/engine/germanHints.ts';
import { pickBatch } from '../src/engine/queue.ts';
import { DrillSession } from '../src/engine/session.ts';
import { sentenceMeaningParts } from '../src/engine/sentenceMeanings.ts';
import type { Data, State } from '../src/types.ts';

it('starts with fresh demo data and persists a review in each deck', async () => {
  const tmp = path.resolve(import.meta.dirname, '../tmp');
  await fs.mkdir(tmp, { recursive: true });
  const demo = await fs.mkdtemp(path.join(tmp, 'snapshot-'));
  let server: Server | undefined;
  try {
    for (const name of ['vocab.json', 'corpus-cloze.json', 'grammar-templates.json']) {
      await fs.copyFile(path.resolve(import.meta.dirname, '../../data', name), path.join(demo, name));
    }
    server = await createApp(demo);
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };
    function request(route: string, body?: unknown): Promise<any> {
      return new Promise((resolve, reject) => {
        const req = http.request({ hostname: '127.0.0.1', port: address.port, path: `/api/${route}`,
          method: body === undefined ? 'GET' : 'POST',
          headers: { Host: '127.0.0.1:8787', 'Content-Type': 'application/json' } }, res => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', chunk => { text += chunk; });
          res.on('error', reject);
          res.on('end', () => {
            try { expect(res.statusCode).toBe(200); resolve(JSON.parse(text)); }
            catch (error) { reject(error); }
          });
        });
        req.on('error', reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    }
    const data: Data = await request('data');
    expect(data.state).toMatchObject({ day: 1, current_node: 'L0', session_log: {}, batches: {} });
    expect(data.reviewedTargets).toEqual([]);
    expect(data.gaps).toEqual([]);
    expect(data.cloze.map(germanHint).every(Boolean)).toBe(true);
    expect(sentenceMeaningParts(data.cloze[0].sentence_masked)).toContainEqual({ text: '_____', blank: true });
    expect(sentenceMeaningParts(data.cloze[0].sentence_masked)).toEqual(expect.arrayContaining([expect.objectContaining({ meaning: 'in the morning' })]));
    const ids = pickBatch(data.vocab, data.state);
    expect(ids).toHaveLength(2);
    data.state = (await request('batch', { day: 1, ids })).state;
    for (const deck of ['A', 'B'] as const) {
      const session = new DrillSession(data, deck);
      const passes = deck === 'A' ? 2 * ids.length : 2;
      for (let i = 0; i < passes; i++) {
        const card = session.current()!;
        const review = session.rate(card, true, false, card.expected, 1);
        expect(review.entry.fsrs).toBe(i >= passes / 2);
        await request('review', review);
      }
      expect(session.current()).toBeNull();
    }
    const live: { state: State } = await request('live');
    expect(Object.values(live.state.cards).filter(card => card.fsrs)).toHaveLength(3);
    expect(Object.values(live.state.session_log)[0]).toMatchObject({ A: { reps: 4 }, B: { reps: 2 } });
    expect((await fs.readdir(path.join(demo, 'backup')))).toHaveLength(2);
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await fs.rm(demo, { recursive: true, force: true });
  }
});
