# inkwell
Minimalist blog-writing app — drafts, an editor, one-click publish. Bun + `bun:sqlite`, zero dependencies.

Drafts autosave as you type.

- **Tech stack:** Bun, SQLite (`bun:sqlite`), vanilla JS

## Architecture

- `src/server.ts` is the composition root for HTTP requests and server startup.
- `src/http/` adapts HTTP to the application; route handlers contain no SQL.
- `src/posts/` owns post operations, search, scheduling, tags, and revisions.
- `src/domain/` contains pure post models, text statistics, tag parsing, safe Markdown rendering, and line diffing.
- `src/database.ts` owns connection lifecycle, versioned migrations, and FTS setup.
- `src/markdown.ts` is a thin compatibility facade over the domain Markdown and reading-time helpers.
```bash
bun run src/server.ts   # http://localhost:4501 — PORT and INKWELL_DB env overrides
bun test            # end-to-end API suite against a temp db
```
| Method | Route | Does |
| --- | --- | --- |
| GET | `/ping` | Liveness check → `pong` |
| GET | `/api/posts` | List `{id, title, status, updated_at, word_count, target_word_count}`, newest updated first (supports `?q=term` / `?search=term`) |
| POST | `/api/posts` | Create a draft from `{title?, content?, target_word_count?}` |
| GET | `/api/posts/:id` | Full post |
| PUT | `/api/posts/:id` | Update `{title?, content?, target_word_count?}` |
| POST | `/api/posts/:id/publish` | Toggle draft ⇄ published |
| DELETE | `/api/posts/:id` | Delete → `{ok: true}` |
| GET | `/feed.xml` | RSS 2.0 feed of published posts, newest updated first (`?limit=` 1–200, default 50) |

## Feed

`GET /feed.xml` serves an RSS 2.0 feed of **published** posts only, newest updated first, at most 50 items by default (`?limit=` accepts 1–200; junk values fall back to the default). Each item links to its reader page (`/p/:id`) and carries `<guid isPermaLink="false">inkwell:post:<id></guid>`, an RFC-822 `<pubDate>`, and a `<description>` holding the same safely-rendered HTML the preview shows — titles and content are XML-escaped, and characters XML 1.0 forbids outright are stripped, so a feed is never broken by what you typed. Due scheduled posts are swept in at request time, exactly like `GET /api/posts`. The page advertises the feed with `<link rel="alternate" type="application/rss+xml" href="/feed.xml">`.

## Public Reader Page

Published posts get a clean, shareable reader view at `GET /p/:id`. Drafts and scheduled posts stay private (`404`). Use **copy link** in the More menu’s Post section to copy the URL; the button is enabled only for published posts.

## Keyboard Shortcuts

- `Cmd+N` / `Ctrl+N`: Create new post
- `Cmd+P` / `Ctrl+P`: Open posts panel
- `Cmd+S` / `Ctrl+S`: Save current post
- `Cmd+Enter` / `Ctrl+Enter`: Cycle view mode (edit → split → preview)
- `Cmd++` / `Ctrl++`: Increase font size
- `Cmd+-` / `Ctrl+-`: Decrease font size
- `Cmd+Shift+F` / `Ctrl+Shift+F`: Toggle focus mode
- `?` or `Cmd+/` / `Ctrl+/`: Open/toggle keyboard shortcuts help modal
- `Esc`: Close the shortcuts modal, posts drawer, or More menu / exit focus mode

An interactive keyboard shortcuts modal is accessible via the More menu's `shortcuts` button or `?` / `Cmd+/` shortcut.

## Quiet Room Layout

Inkwell opens as a quiet room: one centered column of text, no sidebar, no button strips. Everything else waits in two unobtrusive menus and gets out of the way after use.

- **Posts drawer** (`☰` button or `Cmd+P` / `Ctrl+P`): slides in from the left with the search filter (`#search-input`), `+ new`, the post list, and the total post count. It closes on `Esc`, on a click outside, or after opening a post / creating a new one.
- **More menu** (`⋯` button): a popover holding the theme picker (dark / light / sepia / forest / midnight / ocean / rose / graphite), text size (`A−` / `A+`), the word goal, the view-mode switch, focus mode, keyboard shortcuts, publish/unpublish, copy link, and delete.
- **Editor footer**: readouts only — word count, reading time (`N min read`), character count, paragraph count, sentence count, and auto-save status (`saved`/`saving`).

## View Modes

- **edit**: textarea only.
- **split**: editor on the left, live-rendered markdown preview on the right, with a divider and `MARKDOWN` / `PREVIEW` pane labels; the preview updates on every keystroke.
- **preview**: rendered output only.

Cycle with `Cmd+Enter` / `Ctrl+Enter` or use the mode switch inside the More menu (`⋯`). The chosen mode persists while switching posts. Below ~860px viewport width, split mode stacks the panes vertically.

