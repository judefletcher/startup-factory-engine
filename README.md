# Startup Factory Engine

A read-only market-research tool. It analyzes **publicly available** discussions and
software reviews to surface recurring complaints, feature requests, pricing objections,
and onboarding friction across business-software markets — then ranks where customers
consistently experience problems, to help builders create products that address genuine
unmet needs.

It produces aggregated insights and trend analysis. It does **not** profile individual users.

## How it uses the Reddit API (read-only)

This application is strictly **read-only**. Via the Reddit API it will:

- Retrieve **public** posts and comments from relevant subreddits where people discuss
  software products, business operations, and professional workflows.

It does **not**, and will never:

- Submit posts or comments
- Vote on content
- Send messages or DMs
- Access private/quarantined communities
- Collect personal user information beyond the public content returned by the API

The Reddit integration lives in [`src/sources/reddit.ts`](src/sources/reddit.ts) and uses
application-only OAuth (`client_credentials`) with a descriptive `User-Agent`, with polite
rate-limiting. Reddit is one of several public sources (alongside manually imported review
text); see [`src/sources/`](src/sources).

## What it does (pipeline)

```
ingest public discussions  →  LLM classifies each item (complaint / feature request /
pricing objection / onboarding friction / praise / noise)  →  aggregate & score recurring
themes per market  →  ranked dashboard + report
```

## Tech

- **Node.js ≥ 22.5**, TypeScript (run directly via `tsx`, no build step)
- **SQLite** (`node:sqlite`) for local storage — one file, no external DB
- **OpenAI API** for classification + theme synthesis (Structured Outputs)
- **Express** dashboard with live progress monitoring (Server-Sent Events)

## Run it

```bash
npm install
cp .env.example .env      # add OPENAI_API_KEY; Reddit creds optional
npm run ui                # dashboard at http://localhost:3000
# or headless:
npm run run               # ingest → classify → score → digest
```

| Command | Description |
|---|---|
| `npm run ui` | Local dashboard (run + monitor) |
| `npm run ingest` | Pull from configured public sources (Reddit, etc.) |
| `npm run import <market> <file.txt>` | Import complaint text gathered manually |
| `npm run classify` | Classify ingested items |
| `npm run score` | Rank opportunities per market |
| `npm run digest` | Write a ranked report |
| `npm run reset` | Clear local data |

## Configuration

Markets to analyze are defined in [`config/markets.json`](config/markets.json).
Secrets are read from `.env` (never committed). See [`.env.example`](.env.example).

## License

Personal / internal use.
