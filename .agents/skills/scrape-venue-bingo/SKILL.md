---
name: scrape-venue-bingo
description: Scrape a public zoo, museum, aquarium, botanical garden, science center, park, or historic site website to build or refresh a validated venues/<slug>.json bingo file with optional thumbnails, emoji fallbacks, and updated venues/index.json.
---
# Scrape & Build a Venue Bingo JSON

Turn an official venue website (or saved HTML / visitor guide) into a clean, verified `venues/<slug>.json` file for **Open Bingo**.

## Guardrails

- **Official, public sources only:** Use the venue's official animal/exhibit/gallery directory, sitemap, or public visitor map.
- **Respect site policies:** Always check `robots.txt` (`scripts/fetch-page-text.mjs` enforces `Disallow` rules automatically with exit code `2`). Space multi-page fetches politely (~1s apart).
- **Never bypass anti-bot protection:** If `scripts/fetch-page-text.mjs` exits with code `3` (e.g., Cloudflare anti-bot challenge like `museums.kenosha.org`), do **not** attempt to bypass it. Ask the user to save the public webpage HTML in their browser and re-run with `--from-file <saved.html> --base-url "<url>"`, or use officially indexed public pages / visitor maps.
- **Zero hallucinations:** Every entry in `items` must appear on the official source. Never pad a list with guessed items to reach 24.

## Workflow

### 1. Identify the venue & mode

- **New venue:** Choose a lowercase kebab-case `id` (e.g., `kenosha-public-museums`, `shedd-aquarium`) and target file `venues/<id>.json`.
- **Refresh existing venue:** Read the existing `venues/<id>.json` and start from `metadata.sourceUrl`. Report added, updated, and removed items clearly.

### 2. Extract structured cards, thumbnails, and headings

Run the bundled zero-dependency extractor first:

```bash
node scripts/fetch-page-text.mjs "<official-directory-url>"
```

Inspect the JSON output:
- **`cards`**: Pre-matched `{ name, image, category, area, url }` extracted from `<article>` blocks and linked thumbnail images (automatically prefers ~300–480px `srcset` thumbnails, resolves protocol-relative `//...` URLs, and filters out 1×1 tracking pixels and badge SVGs).
- **`headings` / `listItems`**: Useful when exhibit pages list highlights in prose or bullet lists rather than card grids.
- **`sameOriginLinks`**: Check for category subpages or pagination (`?sf_paged=2`, `/exhibits/...`).

### 3. Curate & normalize `items`

Read `schemas/venue.schema.json` and `references/emoji-guide.md` before writing the JSON.

- **Deduplicate** case-insensitively and strip UI noise (`"Learn more"`, `"Buy Tickets"`, `"Plan your visit"`).
- **Keep names print-friendly:** Aim for **<= 38–42 characters** so names fit cleanly in 5×5 squares.
- **Always set an accurate `emoji` fallback:** Even when attaching an official `image` thumbnail (`https://...`), always include `emoji` so offline play, blocked image hosts, and emoji-only classroom printing look great.
- **Include `area` and `category` when available:** Group items into 3–8 balanced `category` values (used for filter chips) and include `area` (e.g., `"The Wisconsin Story (1st Floor)"`, `"Big Cat Country"`) when the site provides hall/zone names.
- **Optional venue cover `image`:** Set a crisp `https://` cover thumbnail on the venue object for the Open Bingo Explorer cards.

### 4. Fill venue metadata & accessible theme

- Set `type` to one of: `zoo`, `museum`, `aquarium`, `botanical-garden`, `science-center`, `park`, `historic-site`, `other`.
- Omit `theme`, `itemLabel`, and `bingo.instructions` unless custom overrides add clear value—defaults adapt automatically to `type` and pass WCAG AA contrast.
- Always populate `metadata.sourceUrl`, `metadata.lastVerified` (`YYYY-MM-DD`), and `metadata.contributors`.

### 5. Validate, rebuild index, and spot-check

```bash
node scripts/validate-venues.mjs --build-index
```

Fix every error (and inspect any >42-char warnings) until both `venues/<id>.json` and `venues/index.json` pass cleanly. Spot-check at least 5 items directly against the official source output to confirm exact spelling and zero fabricated entries.
