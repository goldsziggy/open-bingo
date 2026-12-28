# Contributing to Open Bingo

Welcome! **Open Bingo** is powered by community-contributed JSON files so families, teachers, and visitors anywhere can play on their phone or print randomized packets for their local **zoos, museums, aquariums, botanical gardens, science centers, parks, and historic sites**.

You do **not** need to touch HTML, CSS, or JavaScript to add a new venue.

---

## Option 1: Request My Zoo or Museum (No Code Needed)

Click **🙋 Request My Zoo or Museum** right inside Open Bingo (or open the **[Request a Local Zoo or Museum](.github/ISSUE_TEMPLATE/request-venue.yml)** issue form directly on GitHub).

Fill in your venue's name, city, official website, and optional exhibit directory link. The form creates a pre-labeled `venue-request` GitHub Issue that any contributor—or AI agent running our bundled skill—can turn into a verified JSON pull request.

---

## Option 2: Add a Venue JSON via Pull Request

### 1. Create `venues/<your-venue-slug>.json`

Copy [examples/museum-template.json](examples/museum-template.json) (or an existing file in `venues/`) into `venues/<your-venue-slug>.json`.

- Use lowercase kebab-case for the filename and `id` (e.g., `venues/kenosha-public-museums.json` with `"id": "kenosha-public-museums"`).
- Keep `"$schema": "../schemas/venue.schema.json"` at the top for automatic IDE autocomplete and inline validation.

### 2. Required Fields

| Field | Example | Rules |
| --- | --- | --- |
| `id` | `"kenosha-public-museums"` | Lowercase kebab-case, 2–64 chars, must match filename |
| `name` | `"Kenosha Public Museums"` | Official display name (2–100 chars) |
| `type` | `"museum"` | One of: `zoo`, `museum`, `aquarium`, `botanical-garden`, `science-center`, `park`, `historic-site`, `other` |
| `location` | `{ "city": "Kenosha", "region": "WI", "country": "US" }` | `city` and `country` required; `region` optional |
| `items` | `[{ "name": "Schaefer Mammoth Replica", "emoji": "🦣", "category": "Kenosha Public Museum" }]` | **At least 24 unique items** (max 500) |

### 3. Photos, Emoji Fallbacks & Helpful Optional Fields

- **`image` & `emoji` (venue and per-item):** Provide an optional `https://` thumbnail (`~300–480px` wide) or safe repo-relative image path alongside `emoji`. Open Bingo loads photos lazily and **automatically falls back to `emoji`** if an image is blocked, offline, or toggled off for monochrome classroom printing!
- **`area` & `hint`:** Optional gallery, habitat, or kid-friendly clue displayed subtly on cards and tooltips.
- **`itemLabel` & `theme`:** Automatically default based on `type` with WCAG AA contrast. Custom `theme.accent` hex values should have >= 4.5:1 contrast with `#ffffff`.
- **`metadata`:** Record `sourceUrl`, `lastVerified` (`YYYY-MM-DD`), and `contributors`.

### 4. Validate & Rebuild `venues/index.json`

Requires Node.js 20+ (zero `npm install` needed):

```bash
node scripts/validate-venues.mjs --build-index
```

### 5. Preview Locally

Start a local static HTTP server from the repo root:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/?venue=<your-venue-slug>` and test Phone Play, all 3 themes, and Print Packet (`Ctrl+P` / `Cmd+P`).

### 6. Open a Pull Request

Commit both `venues/<your-venue-slug>.json` and the updated `venues/index.json`. GitHub Actions automatically validates your venue JSON and runs unit tests on every PR.

---

## Option 3: Build or Refresh a Venue with AI Agents

This repository ships an open Agent Skill at [`.agents/skills/scrape-venue-bingo/SKILL.md`](.agents/skills/scrape-venue-bingo/SKILL.md) plus a zero-dependency page extractor at [`scripts/fetch-page-text.mjs`](scripts/fetch-page-text.mjs).

1. Give your agent (Antigravity, Claude Code, Codex, Cursor, or Copilot) the venue's official animal/exhibit directory URL and ask it to run `scrape-venue-bingo`.
2. `fetch-page-text.mjs` checks `robots.txt`, extracts structured cards with thumbnail URLs and exhibit areas, detects Cloudflare/anti-bot challenges cleanly without bypassing (offering `--from-file` for browser-saved HTML), validates the output, and rebuilds `venues/index.json`.

---

## Quality Guidelines

- **Real, verified items only:** Pull items from official venue websites, visitor maps, or recent in-person visits. Never invent exhibits.
- **Always supply an accurate `emoji`:** Even when `image` is present, `emoji` guarantees offline and ink-saver emoji-only mode work cleanly.
- **Keep names concise:** Aim for <= 38–42 characters so squares stay crisp across 5×5 cards on phones and paper.
- **Respect site policies:** Honor `robots.txt` and never bypass anti-bot challenges, CAPTCHAs, or paywalls.
