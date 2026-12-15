# Story Writer

[中文](README.md) | **English**

A local AI story-writing harness. Chat with the AI on the left; your book lives on the right, organized by chapter. Instead of relying on the model to remember everything, Story Writer keeps the story's memory as structured data — bible, outline, chapter summaries, character states, versions and storylines — and assembles exactly what the model needs for each call.

![Story Writer interface](docs/images/guide/en-layout.png)

## Features

- **Brainstorm → outline → beats → text.** Talk through your idea, let the AI build an outline, plan each chapter's beats, then write. Every step can be revised at any time, and you can pick a writing pace per chapter (planned, beat by beat, co-write, freeform, quick).
- **Story bible.** Characters, places, factions, items and rules. Entries are sent to the model when their keywords come up, the way SillyTavern world books work. Imports SillyTavern world books and character cards (PNG / JSON, V1–V3).
- **Proposals, not surprises.** When the AI wants to add a setting, change the outline or edit your text, it shows a card with a diff. Nothing changes until you accept it.
- **Editing.** Select text to rewrite, expand, condense or restyle it; leave comments and have the AI revise by them; undo/redo every change; full version history with diffs.
- **Storylines.** Branch the whole story to try another direction, then compare or switch back.
- **Story map and characters.** Events, foreshadowing and cause-and-effect on a map. Each character's experiences, states and relationships are tracked chapter by chapter.
- **Consistency and edit impact.** Check a chapter against the bible and earlier chapters. When you change an earlier chapter, find what no longer fits in later ones, and fix it there or tie it up later.
- **Import / export.** Import existing drafts (split by chapter headings), export Markdown / TXT, and back up a whole project as a zip.
- **Any OpenAI-compatible model.** DeepSeek, OpenRouter, Ollama, LM Studio and more. Different tasks can use different models (e.g. a cheap one for summaries).
- **Local and private.** Runs on your machine (127.0.0.1 only). API keys stay in a local SQLite database and are never included in backups.
- **No moralizing.** The harness adds no filtering layer, and every system prompt can be viewed and edited in Settings.

## Language

Use the **中文 / EN** switch in the top-right corner to change the interface language. On first launch it follows your browser language.

Only the interface is translated. Your own content (chats, chapters, bible entries) is never translated. The AI-facing prompts are left as they are too.

> **Writing in English?** The built-in prompts are written in Chinese, so the model will tend to reply in Chinese. Add a line such as _"Always reply and write the story in English."_ to **Settings → Current project → Project system prompt**. This covers chat, chapter writing and summaries. Helper tasks such as selection rewrites and character tracking have their own templates under **Settings → Prompt templates**, and you can edit those too.

## Getting started

You need Node.js ≥ 24 (it uses the built-in `node:sqlite`) and an API key for an OpenAI-compatible model. Without a key, you can try everything with the built-in offline mock model.

**Windows:** double-click `start.cmd` in the project folder. The first run installs dependencies, and the browser opens once everything is ready. Double-click `stop.cmd` to stop. You can also just close the browser: unsent text and unsaved edits are kept, and `start.cmd` takes you back to where you left off.

**macOS / Linux / manual:**

```bash
git clone https://github.com/ChenLingD/story-writer.git
cd story-writer
npm install
npm run dev        # backend http://127.0.0.1:8787 + frontend http://127.0.0.1:5173
```

Then open <http://127.0.0.1:5173>, go to **⚙ Settings → Model services**, add your model, and create a project.

The illustrated [user guide](docs/guide.md) is currently in Chinese. Its screenshots still show where everything is.

## Development

```bash
npm test              # unit + integration tests
npm run test:e2e      # browser end-to-end tests (first run: npx playwright install chromium)
npm run lint          # ESLint + TypeScript type checking
npm run i18n:check    # every UI string has an English translation
npm run docs:screens  # regenerate the guide screenshots (docs/images/guide)
```

Data is stored in `data/story.db` (git-ignored).

```
apps/server     Hono backend (harness, LLM adapters, SQLite)
apps/web        React frontend
packages/shared Types and parsers shared by both
docs/           Requirements, architecture, data model, UI, milestones (Chinese)
```

### Translating the interface

UI strings are written in Chinese and wrapped in `tr()`, e.g. `tr('保存')`; the Chinese text is the key. English lives in `apps/web/src/locales/en.ts`. When you add a string, add its English there too; `npm run i18n:check` lists anything missing. Placeholders like `{0}` must appear in both.

## License

[MIT](LICENSE)
