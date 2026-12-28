import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_GRID_SIZE,
  MAX_SHEET_COUNT,
  buildVenueRequestIssueUrl,
  filterItemsByCategories,
  filterVenuesCatalog,
  formatLocation,
  formatVenueRequestMarkdown,
  generateBingoCards,
  getCardInstructions,
  getGridGeometry,
  getWinningLines,
  isValidImageUrl,
  normalizeVenue,
  parseSheetCount,
  sampleItems,
  validateVenueData,
  validateVenueRequestForm,
} from "../assets/bingo-engine.js";

function makeItems(count, category = "Exhibits") {
  return Array.from({ length: count }, (_, idx) => ({
    name: `Item ${idx + 1}`,
    emoji: "🏛️",
    image: idx % 3 === 0 ? `https://example.org/img/${idx + 1}.jpg` : undefined,
    category: idx % 2 === 0 ? category : "Secondary",
  }));
}

function makeVenue(overrides = {}) {
  return {
    id: "sample-museum",
    name: "Sample Museum",
    type: "museum",
    location: { city: "Chicago", region: "IL", country: "US" },
    items: makeItems(30),
    ...overrides,
  };
}

test("parseSheetCount supports family & classroom sizes (1..40) and rejects invalid values", () => {
  for (const bad of ["", "   ", "abc", "NaN", "1e1", "0", "-3", "41", "2.5", "5.9", null, undefined]) {
    const res = parseSheetCount(bad);
    assert.equal(res.ok, false, `Expected "${bad}" to be rejected`);
    assert.ok(res.error);
  }
  assert.equal(MAX_SHEET_COUNT, 40);
  assert.deepEqual(parseSheetCount("1"), { ok: true, value: 1, error: null });
  assert.deepEqual(parseSheetCount("25"), { ok: true, value: 25, error: null });
  assert.deepEqual(parseSheetCount("40"), { ok: true, value: 40, error: null });
});

test("getGridGeometry derives cell counts and free-space index for 3x3, 4x4, and 5x5", () => {
  assert.deepEqual(getGridGeometry(3), {
    gridSize: 3,
    totalCells: 9,
    hasFreeSpace: true,
    freeIndex: 4,
    itemsNeeded: 8,
  });
  assert.deepEqual(getGridGeometry(4), {
    gridSize: 4,
    totalCells: 16,
    hasFreeSpace: false,
    freeIndex: -1,
    itemsNeeded: 16,
  });
  assert.deepEqual(getGridGeometry(5), {
    gridSize: 5,
    totalCells: 25,
    hasFreeSpace: true,
    freeIndex: 12,
    itemsNeeded: 24,
  });
  assert.throws(() => getGridGeometry(6), RangeError);
});

test("isValidImageUrl allows https and safe relative images while blocking XSS/traversal", () => {
  assert.equal(isValidImageUrl("https://racinezoo.org/cdn/shop/files/lion.jpg?width=360"), true);
  assert.equal(isValidImageUrl("assets/items/lion.webp"), true);
  assert.equal(isValidImageUrl("1.png"), true);
  assert.equal(isValidImageUrl("javascript:alert(1)"), false);
  assert.equal(isValidImageUrl("data:image/svg+xml,<svg onload=alert(1)>"), false);
  assert.equal(isValidImageUrl("../secrets.png"), false);
  assert.equal(isValidImageUrl("http://insecure.example.com/a.jpg"), false);
  assert.equal(isValidImageUrl("//protocol-relative.example.com/a.jpg"), false);
});

test("sampleItems returns exact count of unique items without mutating input", () => {
  const source = makeItems(50);
  const snapshot = source.map((x) => x.name);
  const picked = sampleItems(source, 24);

  assert.equal(picked.length, 24);
  assert.equal(new Set(picked.map((x) => x.name)).size, 24);
  assert.deepEqual(
    source.map((x) => x.name),
    snapshot,
  );
  assert.throws(() => sampleItems(makeItems(10), 24), RangeError);
});

test("generateBingoCards generates 30 unique classroom sheets and handles 3x3/4x4/5x5", () => {
  const items = makeItems(45);
  const cards5 = generateBingoCards(items, 30, {
    gridSize: DEFAULT_GRID_SIZE,
    freeSpace: { label: "MUSEUM FREE", emoji: "⭐" },
  });

  assert.equal(cards5.length, 30);
  const signatures = new Set();
  for (const [idx, card] of cards5.entries()) {
    assert.equal(card.sheetNumber, idx + 1);
    assert.equal(card.cells.length, 25);
    assert.equal(card.cells[12].special, true);
    assert.equal(card.cells[12].name, "MUSEUM FREE");
    signatures.add(card.cells.map((c) => c.name).join("|"));
  }
  assert.equal(signatures.size, 30);

  const cards4 = generateBingoCards(items, 2, { gridSize: 4 });
  assert.equal(cards4[0].cells.length, 16);
  assert.equal(cards4[0].cells.some((c) => c.special), false);

  const cards3 = generateBingoCards(items, 2, { gridSize: 3 });
  assert.equal(cards3[0].cells.length, 9);
  assert.equal(cards3[0].cells[4].special, true);
});

test("validateVenueData enforces schema, images, slug match, duplicates, and minimum items", () => {
  const valid = validateVenueData(
    makeVenue({ image: "https://example.org/cover.jpg", imageAlt: "Museum exterior" }),
    "sample-museum",
  );
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, []);

  const badImg = validateVenueData(makeVenue({ image: "javascript:alert(1)" }));
  assert.equal(badImg.valid, false);
  assert.match(badImg.errors.join("\n"), /image must be a valid https/);

  const badSlug = validateVenueData(makeVenue({ id: "wrong-id" }), "sample-museum");
  assert.equal(badSlug.valid, false);
  assert.match(badSlug.errors.join("\n"), /match filename slug/);

  const tooFew = validateVenueData(makeVenue({ items: makeItems(23) }));
  assert.equal(tooFew.valid, false);
  assert.match(tooFew.errors.join("\n"), /at least 24/);

  const dupItems = makeItems(24);
  dupItems[23] = { name: "item 1", emoji: "🏛️" };
  const dupResult = validateVenueData(makeVenue({ items: dupItems }));
  assert.equal(dupResult.valid, false);
  assert.match(dupResult.errors.join("\n"), /duplicates/);
});

test("normalizeVenue preserves images & emoji fallbacks and adapts instructions to grid size", () => {
  const normalized = normalizeVenue(makeVenue({ image: "https://example.org/cover.jpg" }));
  assert.equal(normalized.itemLabel.plural, "exhibits");
  assert.equal(normalized.image, "https://example.org/cover.jpg");
  assert.equal(normalized.items[0].image, "https://example.org/img/1.jpg");
  assert.equal(normalized.items[1].image, "");
  assert.equal(normalized.items[1].emoji, "🏛️");
  assert.equal(formatLocation(normalized.location), "Chicago, IL");

  const instr4 = getCardInstructions(normalized, 4);
  assert.match(instr4.join(" "), /4 in a row/);
  assert.doesNotMatch(instr4.join(" "), /FREE space/);
});

test("filterVenuesCatalog searches name, location, type, and categories", () => {
  const catalog = [
    {
      id: "racine-zoo",
      name: "Racine Zoo",
      type: "zoo",
      location: { city: "Racine", region: "WI", country: "US" },
      categories: ["Mammals", "Birds"],
    },
    {
      id: "kenosha-public-museums",
      name: "Kenosha Public Museums",
      type: "museum",
      location: { city: "Kenosha", region: "WI", country: "US" },
      categories: ["Dinosaur Discovery Museum", "Civil War Museum"],
    },
  ];

  assert.equal(filterVenuesCatalog(catalog, { query: "kenosha" }).length, 1);
  assert.equal(filterVenuesCatalog(catalog, { query: "dinosaur" }).length, 1);
  assert.equal(filterVenuesCatalog(catalog, { type: "zoo" }).length, 1);
  assert.equal(filterVenuesCatalog(catalog, { query: "WI", type: "all" }).length, 2);
  assert.equal(filterVenuesCatalog(catalog, { query: "aquarium" }).length, 0);
});

test("filterItemsByCategories and getWinningLines work across grid sizes", () => {
  const items = makeItems(30, "Dinosaurs");
  assert.equal(filterItemsByCategories(items, []).length, 30);
  assert.equal(filterItemsByCategories(items, ["Dinosaurs"]).length, 15);

  assert.equal(getWinningLines([0, 1, 2, 3, 4], 5).length, 1);
  assert.equal(getWinningLines([0, 6, 12, 18, 24], 5).length, 1);
  assert.equal(getWinningLines([0, 1, 2, 3, 12], 5).length, 0);
  assert.equal(getWinningLines([0, 4, 8], 3).length, 1);
  assert.equal(getWinningLines([3, 6, 9, 12], 4).length, 1);
});

test("venue request form validation and GitHub Issue URL builder encode label & prefill params", () => {
  const invalid = validateVenueRequestForm({
    venueName: "",
    venueType: "museum",
    city: "",
    website: "not-a-url",
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.length >= 3);

  const valid = validateVenueRequestForm({
    venueName: "Field Museum",
    venueType: "museum",
    city: "Chicago",
    region: "IL",
    country: "US",
    website: "https://www.fieldmuseum.org/",
    directoryUrl: "https://www.fieldmuseum.org/exhibitions",
    notes: "Please include SUE the T. rex!",
  });
  assert.equal(valid.valid, true);

  const md = formatVenueRequestMarkdown(valid.data);
  assert.match(md, /Field Museum/);
  assert.match(md, /Chicago, IL/);
  assert.match(md, /SUE the T\. rex/);

  const url = buildVenueRequestIssueUrl(valid.data, {
    githubRepo: "goldsziggy/open-bingo",
    template: "request-venue.yml",
    labels: ["venue-request"],
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://github.com");
  assert.equal(parsed.pathname, "/goldsziggy/open-bingo/issues/new");
  assert.equal(parsed.searchParams.get("labels"), "venue-request");
  assert.equal(parsed.searchParams.get("template"), "request-venue.yml");
  assert.equal(parsed.searchParams.get("venue_name"), "Field Museum");
  assert.equal(parsed.searchParams.get("venue_type"), "Museum");
  assert.equal(parsed.searchParams.get("location"), "Chicago, IL");
  assert.equal(parsed.searchParams.get("website"), "https://www.fieldmuseum.org/");
  assert.match(parsed.searchParams.get("title"), /^\[Venue Request\] Field Museum/);
});
