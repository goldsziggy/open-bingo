/**
 * Live website integration tests driving Open Bingo's scraper and venue contracts
 * against the real public websites of:
 *   1. Racine Zoo (Racine, WI) — https://racinezoo.org/pages/animals
 *   2. Milwaukee County Zoo (Milwaukee, WI) — https://milwaukeezoo.org/visit/meet-our-animals/
 *   3. Kenosha Public Museums (Kenosha, WI) — https://museums.kenosha.org/
 *
 * Run explicitly: node --test scripts/live-sites.test.mjs
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isValidImageUrl, validateVenueData } from "../assets/bingo-engine.js";
import { detectAntiBotChallenge, extractPageSummary } from "./fetch-page-text.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function normalizeName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function readVenue(filename) {
  return JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "venues", filename), "utf8"));
}

test("Live site: Racine Zoo (racinezoo.org/pages/animals) extracts animals + 360px photos matching racine-zoo.json", async () => {
  const url = "https://racinezoo.org/pages/animals";
  const res = await fetch(url, {
    headers: { "User-Agent": "OpenBingoBot/1.0 (+https://github.com/goldsziggy/open-bingo)" },
  });
  assert.equal(res.status, 200, `Expected HTTP 200 from ${url}, got ${res.status}`);

  const summary = extractPageSummary(await res.text(), url);
  assert.ok(summary.cards.length >= 45, `Expected >= 45 Racine Zoo animal cards, got ${summary.cards.length}`);

  const withValidPhotos = summary.cards.filter((c) => c.image && isValidImageUrl(c.image));
  assert.ok(
    withValidPhotos.length >= 40,
    `Expected >= 40 Racine Zoo cards with valid HTTPS photos, got ${withValidPhotos.length}`,
  );

  // Verify live overlap with committed venues/racine-zoo.json
  const venue = readVenue("racine-zoo.json");
  const validation = validateVenueData(venue, "racine-zoo");
  assert.equal(validation.valid, true, validation.errors.join("\n"));

  const liveNames = new Set(summary.cards.map((c) => normalizeName(c.name)));
  const overlap = venue.items.filter(
    (item) =>
      liveNames.has(normalizeName(item.name)) ||
      (normalizeName(item.name) === "spiny tailed lizard" && liveNames.has("spiney tailed lizard")),
  );
  assert.ok(
    overlap.length >= 40,
    `Expected >= 40 racine-zoo.json items present on live page, found ${overlap.length}`,
  );
  assert.ok(
    venue.items.every((item) => Boolean(item.emoji)),
    "Every Racine Zoo item must include an emoji fallback",
  );
});

test("Live site: Milwaukee County Zoo (milwaukeezoo.org/visit/meet-our-animals/) extracts animals + photos + areas matching milwaukee-county-zoo.json", async () => {
  const url = "https://milwaukeezoo.org/visit/meet-our-animals/";
  const res = await fetch(url, {
    headers: { "User-Agent": "OpenBingoBot/1.0 (+https://github.com/goldsziggy/open-bingo)" },
  });
  assert.equal(res.status, 200, `Expected HTTP 200 from ${url}, got ${res.status}`);

  const summary = extractPageSummary(await res.text(), url);
  assert.ok(
    summary.cards.length >= 80,
    `Expected >= 80 Milwaukee County Zoo animal cards, got ${summary.cards.length}`,
  );

  const withValidPhotos = summary.cards.filter((c) => c.image && isValidImageUrl(c.image));
  assert.ok(
    withValidPhotos.length >= 80,
    `Expected >= 80 Milwaukee cards with valid HTTPS photos, got ${withValidPhotos.length}`,
  );

  const withAreas = summary.cards.filter((c) => Boolean(c.area));
  assert.ok(withAreas.length >= 80, `Expected >= 80 Milwaukee cards with exhibit areas, got ${withAreas.length}`);

  // Confirm no tracking pixels or SVG badges leaked into extracted card images
  assert.equal(
    summary.cards.some((c) => /doubleclick|star\.gif|\.svg/i.test(c.image || "")),
    false,
    "Tracking pixels or SVG badges must never appear in extracted card images",
  );

  const venue = readVenue("milwaukee-county-zoo.json");
  const validation = validateVenueData(venue, "milwaukee-county-zoo");
  assert.equal(validation.valid, true, validation.errors.join("\n"));

  const liveNames = new Set(summary.cards.map((c) => normalizeName(c.name)));
  const overlap = venue.items.filter((item) => liveNames.has(normalizeName(item.name)));
  assert.ok(
    overlap.length >= 80,
    `Expected >= 80 milwaukee-county-zoo.json items present on live page, found ${overlap.length}`,
  );
  assert.ok(
    venue.items.every((item) => Boolean(item.emoji)),
    "Every Milwaukee Zoo item must include an emoji fallback",
  );
});

test("Live site: Kenosha Public Museums (museums.kenosha.org) handles live fetch or anti-bot challenge gracefully and validates kenosha-public-museums.json", async () => {
  const url = "https://museums.kenosha.org/kenosha-public-museum/exhibitions/ongoing-exhibits";

  // Drive the CLI directly against the real Kenosha Museums endpoint.
  const cli = spawnSync(process.execPath, [path.join(ROOT_DIR, "scripts", "fetch-page-text.mjs"), url], {
    encoding: "utf8",
    timeout: 20000,
  });

  if (cli.status === 0) {
    const parsed = JSON.parse(cli.stdout);
    assert.ok(
      parsed.headings.length > 0 || parsed.listItems.length > 0,
      "Live HTTP 200 response from museums.kenosha.org should extract exhibits/headings",
    );
  } else {
    // Verify clean anti-bot challenge detection (exit code 3, no crash, no bypass)
    assert.equal(
      cli.status,
      3,
      `Expected exit code 0 (open) or 3 (anti-bot detected) on ${url}, got ${cli.status}: ${cli.stderr}`,
    );
    assert.match(cli.stderr, /anti-bot protection/i);
    assert.match(cli.stderr, /--from-file/);

    // Double-check live response header directly confirms Cloudflare challenge
    const rawRes = await fetch(url);
    const snippet = (await rawRes.text()).slice(0, 2000);
    assert.ok(
      detectAntiBotChallenge(rawRes.status, rawRes.headers, snippet),
      "Non-200 response should correspond to a detected anti-bot challenge",
    );
  }

  // Validate committed Kenosha Public Museums venue JSON and emoji fallbacks for every item
  const venue = readVenue("kenosha-public-museums.json");
  const validation = validateVenueData(venue, "kenosha-public-museums");
  assert.equal(validation.valid, true, validation.errors.join("\n"));
  assert.ok(venue.items.length >= 24, "Kenosha Public Museums must have at least 24 verified exhibits");
  assert.ok(
    venue.items.every((item) => Boolean(item.emoji)),
    "Every Kenosha Public Museums item must include an emoji fallback (critical when image hosts use Cloudflare)",
  );
});
