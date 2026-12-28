# Open Bingo

A fast, zero-build, JSON-powered bingo builder for **zoos, museums, aquariums, botanical gardens, science centers, parks, and historic sites**.

Explore community venues, switch between **3 distinct visual themes** (**Field Guide**, **Stickerbook**, and **Gallery Editorial**), play live on your phone with auto-saved progress, or generate up to **40 unique randomized printable sheets** for a family outing or an entire classroom.

## Features

- **3 Switchable Themes (Top-Right Selector):**
  - **🧭 Field Guide** — Warm linen paper, pine-forest heritage serif, and terracotta `SPOTTED` stamps.
  - **✨ Stickerbook** — Sunlit polka-dot canvas, chunky navy ink outlines, hard shadows, and colorful `B-I-N-G-O` classroom tiles.
  - **🏛️ Editorial** — Gallery alabaster minimalism, hairline grids, numbered `01`–`25` placards, and Klein-blue accents.
- **Venue Explorer:** Search by venue name, city, state, or category and filter by venue type (`Zoo`, `Museum`, `Aquarium`, etc.).
- **Play on Phone (`localStorage`):** Tap squares during your visit with automatic BINGO detection and device-saved progress.
- **Family & Classroom Print Packets (Desktop & Mobile Print Ready):** Generate 1–40 deduplicated random sheets (`1 Solo`, `4 Family`, `10 Group`, `25 Class`, or custom `1–40`) with optional Explorer Name lines, 1-by-1 preview or all-sheet view, and crisp 1-page-per-sheet Letter/A4 printing across all 3 themes from desktop or mobile browsers.
- **Photos with Automatic Emoji Fallbacks:** Items and venues support optional `https://` thumbnails (`image`) that automatically fall back to crisp Unicode emojis when offline, blocked, or toggled to emoji-only mode.
- **Request My Zoo or Museum:** Built-in guided form that pre-fills a labeled GitHub Issue (`venue-request`) using [`.github/ISSUE_TEMPLATE/request-venue.yml`](.github/ISSUE_TEMPLATE/request-venue.yml).
- **Zero Build Step:** Plain static HTML, CSS, and ES Modules—serves directly from GitHub Pages.

## Included Venues

- **Racine Zoo** (`venues/racine-zoo.json`) — 55 animals, 47 official photos, 6 categories
- **Milwaukee County Zoo** (`venues/milwaukee-county-zoo.json`) — 109 animals, 105 official photos + exhibit areas, 8 categories
- **Kenosha Public Museums** (`venues/kenosha-public-museums.json`) — 34 exhibits across Kenosha Public Museum, Dinosaur Discovery Museum, and Civil War Museum

## Quick Start (Local Development)

Serve the repository over HTTP (browsers block `fetch()` over `file://`):

```bash
python3 -m http.server 8000
```

Open `http://localhost:8000` in your browser.

## Validation & Tests

Requires Node.js 20+ (no `npm install` needed):

```bash
# Validate all venue JSONs and verify venues/index.json is in sync
node scripts/validate-venues.mjs

# Rebuild venues/index.json after adding or editing a venue
node scripts/validate-venues.mjs --build-index

# Run offline unit tests
node --test scripts/bingo-engine.test.mjs scripts/fetch-page-text.test.mjs

# Drive live integration tests against Racine Zoo, Milwaukee County Zoo & Kenosha Museums websites
node --test scripts/live-sites.test.mjs
```

## Adding Your Local Zoo or Museum

- **No code required:** Click **Request My Zoo or Museum** in the app (or open a [Venue Request issue](.github/ISSUE_TEMPLATE/request-venue.yml)).
- **Submit a JSON PR:** Follow **[CONTRIBUTING.md](CONTRIBUTING.md)** or run the built-in **[`scrape-venue-bingo`](.agents/skills/scrape-venue-bingo/SKILL.md)** agent skill.

## Customizing for Forks

Edit [`assets/site-config.json`](assets/site-config.json) to configure `siteName`, `defaultTheme`, `githubRepo`, `contributeUrl`, `requestIssueLabels`, `supportLink` (set to `null` to hide), and `printSponsors` (`enabled` defaults to `false`).
