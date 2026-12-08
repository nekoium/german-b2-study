# German B2 Study

[Try the live demo](https://german-b2.nekoium.com/). It uses the small public sample and saves progress only in your browser.

A local study notebook for a 14-day German practice sprint. Deck A uses vocabulary clozes and meaning hints. Deck B uses B1 and B2 grammar drills. The app schedules reviews with FSRS and saves progress on your computer.

## Run locally

Use Node.js 24 or later and a current browser with Web Locks support.

```sh
cd app
npm ci
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). Keep the server on loopback. It has no user authentication and is not intended for public hosting.

The app creates `data/state.json`, `data/gaps.json`, and `data/reviews.jsonl` on first start. It stores backups under `data/backup/` and keeps active sessions in browser storage. To use a separate data directory, set `DATA_DIR` to a directory that contains copies of `vocab.json`, `corpus-cloze.json`, and `grammar-templates.json`. If you run more than one copy, use a separate directory and set a different `PORT` for each copy. The Form C feature copies a prompt to your clipboard. Review it for personal text before pasting it into another service.

## Snapshot scope

This snapshot preserves the app before its redesign. The public repository starts with fresh history. It does not contain the original study corpus, private project notes, learner state, review history, exports, screenshots, or redesign prototypes.

The five files in `data/` contain a small, original demo: three vocabulary targets, four clozes, three grammar templates, and matching hint and dictionary samples. The demo exercises both decks. It is not the original 14-day curriculum or a full B2 course. No third-party dataset or media asset is bundled. Installed dependencies have their own licenses. This repository does not grant a separate license for the app or demo content.

## Verify

From `app/`, run `npm run verify` to type-check, run tests with the demo fixtures, and build the app. Tests that require the original corpus are not included. The snapshot updates the test runner to address reported development dependency vulnerabilities. App source and runtime dependencies are unchanged.
