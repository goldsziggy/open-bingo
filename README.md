# Open Bingo

**Live site:** **[openbingo.cloud.run](https://openbingo.cloud.run)**

> **Getting kids excited to explore.**  
> Open Bingo is a free, open learning tool for printable and phone-playable bingo across our nation's zoos, parks, museums, gardens, and more—built for family outings and classrooms.

Explore community-verified venues, switch between **3 distinct visual themes** (**Field Guide**, **Stickerbook**, and **Editorial**), print up to **40 unique randomized sheets** for a family trip or an entire classroom, or switch to **Play on Phone** with auto-saved progress.

## Why I Built Open Bingo

Over the summer, my son and I spent a lot of time visiting museums and parks—often going back to the same favorite spots. To keep every trip feeling fresh, we started making bingo sheets for the animals and exhibits.

Before long, it turned into a friendly little competition: planning out our route, keeping our eyes peeled, and racing to see who could actually get bingo first. I built Open Bingo so other families, teachers, and kids can bring that same spark to their next outing.

## Features

- **Print-First Builder (`1–40` Unique Sheets):** Clicking any venue opens straight into **Print Packet** mode (`1 Solo`, `4 Family`, `10 Group`, `25 Class`, or custom `1–40` deduplicated sheets) with optional Explorer Name lines, 1-by-1 preview or all-sheet view, and crisp 1-page-per-sheet Letter/A4 printing from desktop or mobile browsers.
- **Play on Phone (`localStorage`):** Flip to **Play on Phone** (`?mode=play`) to tap squares live during your visit with automatic BINGO detection and device-saved progress.
- **3 Switchable Themes (Top-Right Selector):**
  - **🧭 Field Guide** — Calm warm linen canvas, pine-forest heritage serif, hairline cards, and terracotta `SPOTTED` stamps.
  - **✨ Stickerbook** — Sunlit polka-dot canvas, chunky navy ink outlines, hard shadows, and colorful `B-I-N-G-O` classroom tiles.
  - **🏛️ Editorial** — Gallery alabaster minimalism, hairline grids, numbered `01`–`25` placards, and Klein-blue accents.
- **Fast Venue Explorer Built for 1,000+ Venues:** Simplified hero with a wide search bar, precomputed multi-token search index across name, city, state, type, and categories, incremental lazy-loaded catalog batches (`IntersectionObserver` + accessible "Show more" fallback), bounded LRU venue caching, and gzip-compressed static serving.
- **Photos with Automatic Emoji Fallbacks:** Venues and items support optional `https://` thumbnails (`image`) that automatically fall back to crisp Unicode emojis when offline, blocked, or toggled to emoji-only mode.
- **Request a Venue:** Built-in guided form that pre-fills a labeled GitHub Issue (`venue-request`) using [`.github/ISSUE_TEMPLATE/request-venue.yml`](.github/ISSUE_TEMPLATE/request-venue.yml).
- **Zero Build Step:** Plain static HTML, CSS, and ES Modules—serves cleanly from **Google Cloud Run** (via zero-dependency [`server.mjs`](server.mjs)) or directly from GitHub Pages.

## Included Venues (12 Venues · 917 Verified Items)

### Chicagoland (IL)
- **Lincoln Park Zoo** ([`venues/lincoln-park-zoo.json`](venues/lincoln-park-zoo.json), Chicago, IL) — 155 animals, 155 official photos, 6 categories
- **Field Museum** ([`venues/field-museum.json`](venues/field-museum.json), Chicago, IL) — 31 halls & exhibits, 31 official photos, 4 categories
- **Griffin Museum of Science and Industry** ([`venues/griffin-msi.json`](venues/griffin-msi.json), Chicago, IL) — 29 exhibits, 29 official photos, 4 categories
- **Chicago Botanic Garden** ([`venues/chicago-botanic-garden.json`](venues/chicago-botanic-garden.json), Glencoe, IL) — 39 gardens & natural areas, 4 categories

### Milwaukee & Wisconsin (WI)
- **Milwaukee County Zoo** ([`venues/milwaukee-county-zoo.json`](venues/milwaukee-county-zoo.json), Milwaukee, WI) — 109 animals, 105 official photos + exhibit areas, 8 categories
- **Discovery World** ([`venues/discovery-world.json`](venues/discovery-world.json), Milwaukee, WI) — 28 exhibits, 28 official photos across Tech Side, Aqua Side & Outside
- **Racine Zoo** ([`venues/racine-zoo.json`](venues/racine-zoo.json), Racine, WI) — 55 animals, 47 official photos, 6 categories
- **Henry Vilas Zoo** ([`venues/henry-vilas-zoo.json`](venues/henry-vilas-zoo.json), Madison, WI) — 52 animals, 52 official photos, 6 categories
- **Kenosha Public Museums** ([`venues/kenosha-public-museums.json`](venues/kenosha-public-museums.json), Kenosha, WI) — 34 exhibits across Kenosha Public Museum, Dinosaur Discovery Museum, and Civil War Museum

### National Favorites
- **Saint Louis Zoo** ([`venues/saint-louis-zoo.json`](venues/saint-louis-zoo.json), St. Louis, MO) — 174 animals, 174 official photos, 6 categories
- **Smithsonian's National Zoo** ([`venues/smithsonian-national-zoo.json`](venues/smithsonian-national-zoo.json), Washington, DC) — 120 animals, 120 official photos, 6 categories
- **San Diego Zoo** ([`venues/san-diego-zoo.json`](venues/san-diego-zoo.json), San Diego, CA) — 91 animals, 91 official photos, 6 categories

## Quick Start (Local Development)

Serve the repository over HTTP (browsers block `fetch()` over `file://`):

```bash
# Built-in zero-dependency Node static server (same server used in production, with gzip)
PORT=8000 node server.mjs

# Or with Python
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

# Run live integration checks against official venue websites
node --test scripts/live-sites.test.mjs
```

## Adding Your Local Zoo or Museum

- **No code required:** Click **Request a venue** at [openbingo.cloud.run](https://openbingo.cloud.run) (or open a [Venue Request issue](.github/ISSUE_TEMPLATE/request-venue.yml)).
- **Submit a JSON PR:** Follow **[CONTRIBUTING.md](CONTRIBUTING.md)** or run the built-in **[`scrape-venue-bingo`](.agents/skills/scrape-venue-bingo/SKILL.md)** agent skill.

## Customizing for Forks

Edit [`assets/site-config.json`](assets/site-config.json) to configure `siteName`, `defaultTheme`, `githubRepo`, `contributeUrl`, `requestIssueLabels`, `supportLink` (set to `null` to hide), and `printSponsors` (`enabled` defaults to `false`).
