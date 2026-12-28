# Repository Instructions for Coding Agents

This repository is a zero-build static web app (HTML + CSS + ES Modules) powered by JSON venue files under `venues/`.

## Key Commands

- Validate all venues and check `venues/index.json` sync: `node scripts/validate-venues.mjs`
- Regenerate `venues/index.json` after editing/adding a venue: `node scripts/validate-venues.mjs --build-index`
- Validate a single JSON file: `node scripts/validate-venues.mjs path/to/file.json`
- Run unit tests: `node --test scripts/bingo-engine.test.mjs`
- Extract clean headings/list items from a public venue webpage (checks `robots.txt` first): `node scripts/fetch-page-text.mjs <url>`

## Guardrails

- Keep runtime zero-build and dependency-free so GitHub Pages serves directly from the repo root.
- Never interpolate venue JSON strings into `innerHTML`; use `document.createElement` and `.textContent` to preserve CSP and prevent XSS.
- Keep `assets/bingo-engine.js` browser- and Node-compatible (standard ESM, no Node built-ins).
- Never invent or hallucinate venue items. Every item in `venues/*.json` must come from an official venue source recorded in `metadata.sourceUrl`.

## Available Skills

- `.agents/skills/scrape-venue-bingo/SKILL.md`: End-to-end procedure to build or refresh a validated `venues/<slug>.json` file from a public zoo, museum, aquarium, garden, or park website.
