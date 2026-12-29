/**
 * Core domain logic for Open Bingo.
 * Shared between the static browser app and Node.js CLI/tests (zero dependencies).
 */

export const SUPPORTED_GRID_SIZES = Object.freeze([3, 4, 5]);
export const DEFAULT_GRID_SIZE = 5;
export const MIN_VENUE_ITEMS = 24;
export const MIN_SHEET_COUNT = 1;
export const MAX_SHEET_COUNT = 40;
export const DEFAULT_CATALOG_PAGE_SIZE = 18;

export const VENUE_TYPES = Object.freeze([
  "zoo",
  "museum",
  "aquarium",
  "botanical-garden",
  "science-center",
  "park",
  "historic-site",
  "other",
]);

/** All default accent colors pass WCAG 2.1 AA (>= 4.5:1) with white text. */
export const VENUE_TYPE_DEFAULTS = Object.freeze({
  zoo: {
    label: "Zoo",
    emoji: "🦁",
    itemLabel: { singular: "animal", plural: "animals" },
    theme: { primary: "#1f4524", accent: "#2e7d32", surface: "#e8f5e9" },
  },
  museum: {
    label: "Museum",
    emoji: "🏛️",
    itemLabel: { singular: "exhibit", plural: "exhibits" },
    theme: { primary: "#2e2a72", accent: "#4338ca", surface: "#eef2ff" },
  },
  aquarium: {
    label: "Aquarium",
    emoji: "🐠",
    itemLabel: { singular: "sea creature", plural: "sea creatures" },
    theme: { primary: "#0c4a6e", accent: "#0369a1", surface: "#e0f2fe" },
  },
  "botanical-garden": {
    label: "Botanical Garden",
    emoji: "🌿",
    itemLabel: { singular: "plant", plural: "plants" },
    theme: { primary: "#14532d", accent: "#15803d", surface: "#dcfce7" },
  },
  "science-center": {
    label: "Science Center",
    emoji: "🔭",
    itemLabel: { singular: "exhibit", plural: "exhibits" },
    theme: { primary: "#4c1d95", accent: "#6d28d9", surface: "#f3e8ff" },
  },
  park: {
    label: "Park",
    emoji: "🌲",
    itemLabel: { singular: "landmark", plural: "landmarks" },
    theme: { primary: "#365314", accent: "#4d7c0f", surface: "#ecfccb" },
  },
  "historic-site": {
    label: "Historic Site",
    emoji: "🏰",
    itemLabel: { singular: "landmark", plural: "landmarks" },
    theme: { primary: "#78350f", accent: "#b45309", surface: "#fef3c7" },
  },
  other: {
    label: "Venue",
    emoji: "🎯",
    itemLabel: { singular: "item", plural: "items" },
    theme: { primary: "#1e3a5f", accent: "#1d4ed8", surface: "#eff6ff" },
  },
});

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_RELATIVE_IMAGE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._/-]*\.(?:png|jpe?g|webp|gif|avif|svg)$/i;
const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

const ALLOWED_ROOT_KEYS = new Set([
  "$schema",
  "id",
  "name",
  "type",
  "location",
  "website",
  "description",
  "emoji",
  "image",
  "imageAlt",
  "itemLabel",
  "theme",
  "bingo",
  "metadata",
  "items",
]);
const ALLOWED_LOCATION_KEYS = new Set(["city", "region", "country"]);
const ALLOWED_ITEM_LABEL_KEYS = new Set(["singular", "plural"]);
const ALLOWED_THEME_KEYS = new Set(["primary", "accent", "surface"]);
const ALLOWED_BINGO_KEYS = new Set(["title", "freeSpace", "instructions"]);
const ALLOWED_FREE_SPACE_KEYS = new Set(["label", "emoji"]);
const ALLOWED_METADATA_KEYS = new Set(["sourceUrl", "lastVerified", "contributors"]);
const ALLOWED_ITEM_KEYS = new Set(["name", "emoji", "image", "imageAlt", "category", "area", "hint"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isValidHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validate safe image URLs: HTTPS URLs or safe relative paths without traversal or scripts.
 */
export function isValidImageUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith("https://")) {
    return isValidHttpUrl(trimmed);
  }
  if (trimmed.includes("..") || trimmed.includes("://") || trimmed.startsWith("//")) {
    return false;
  }
  return SAFE_RELATIVE_IMAGE_RE.test(trimmed);
}

function checkUnknownKeys(obj, allowed, prefix, errors) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      errors.push(`${prefix}has unsupported property "${key}".`);
    }
  }
}

function validateString(value, field, { min = 1, max = 100, required = false } = {}, errors) {
  if (value === undefined) {
    if (required) errors.push(`${field} is required.`);
    return;
  }
  if (typeof value !== "string") {
    errors.push(`${field} must be a string.`);
    return;
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    errors.push(`${field} must be between ${min} and ${max} characters.`);
  }
}

/**
 * Compute grid geometry from gridSize (3, 4, or 5) without scattered magic numbers.
 */
export function getGridGeometry(gridSize = DEFAULT_GRID_SIZE) {
  if (!SUPPORTED_GRID_SIZES.includes(gridSize)) {
    throw new RangeError(
      `Unsupported gridSize ${gridSize}; expected one of ${SUPPORTED_GRID_SIZES.join(", ")}.`,
    );
  }
  const totalCells = gridSize * gridSize;
  const hasFreeSpace = gridSize % 2 === 1;
  const freeIndex = hasFreeSpace ? Math.floor(totalCells / 2) : -1;
  const itemsNeeded = hasFreeSpace ? totalCells - 1 : totalCells;
  return { gridSize, totalCells, hasFreeSpace, freeIndex, itemsNeeded };
}

/**
 * Validate a raw venue JSON object against the venue schema rules.
 */
export function validateVenueData(data, expectedId) {
  const errors = [];
  const warnings = [];

  if (!isPlainObject(data)) {
    return { valid: false, errors: ["Venue JSON must be an object."], warnings };
  }

  checkUnknownKeys(data, ALLOWED_ROOT_KEYS, "", errors);

  if (typeof data.id !== "string" || !SLUG_RE.test(data.id) || data.id.length < 2 || data.id.length > 64) {
    errors.push('id must be lowercase kebab-case (2-64 chars, e.g. "racine-zoo").');
  } else if (expectedId && data.id !== expectedId) {
    errors.push(`id "${data.id}" must match filename slug "${expectedId}".`);
  }

  validateString(data.name, "name", { min: 2, max: 100, required: true }, errors);

  if (!VENUE_TYPES.includes(data.type)) {
    errors.push(`type must be one of: ${VENUE_TYPES.join(", ")}.`);
  }

  if (!isPlainObject(data.location)) {
    errors.push("location is required and must be an object with city and country.");
  } else {
    checkUnknownKeys(data.location, ALLOWED_LOCATION_KEYS, "location ", errors);
    validateString(data.location.city, "location.city", { min: 1, max: 80, required: true }, errors);
    validateString(data.location.region, "location.region", { min: 1, max: 80 }, errors);
    validateString(data.location.country, "location.country", { min: 2, max: 64, required: true }, errors);
  }

  if (data.website !== undefined && !isValidHttpUrl(data.website)) {
    errors.push("website must be a valid http(s) URL.");
  }

  validateString(data.description, "description", { min: 1, max: 240 }, errors);
  validateString(data.emoji, "emoji", { min: 1, max: 16 }, errors);

  if (data.image !== undefined && !isValidImageUrl(data.image)) {
    errors.push("image must be a valid https:// URL or safe relative image path.");
  }
  validateString(data.imageAlt, "imageAlt", { min: 1, max: 140 }, errors);

  if (data.itemLabel !== undefined) {
    if (!isPlainObject(data.itemLabel)) {
      errors.push("itemLabel must be an object with singular and plural strings.");
    } else {
      checkUnknownKeys(data.itemLabel, ALLOWED_ITEM_LABEL_KEYS, "itemLabel ", errors);
      validateString(data.itemLabel.singular, "itemLabel.singular", { min: 1, max: 32, required: true }, errors);
      validateString(data.itemLabel.plural, "itemLabel.plural", { min: 1, max: 32, required: true }, errors);
    }
  }

  if (data.theme !== undefined) {
    if (!isPlainObject(data.theme)) {
      errors.push("theme must be an object.");
    } else {
      checkUnknownKeys(data.theme, ALLOWED_THEME_KEYS, "theme ", errors);
      for (const key of ["primary", "accent", "surface"]) {
        if (data.theme[key] !== undefined && (typeof data.theme[key] !== "string" || !HEX_COLOR_RE.test(data.theme[key]))) {
          errors.push(`theme.${key} must be a 6-digit hex color (e.g. "#1f4524").`);
        }
      }
    }
  }

  if (data.bingo !== undefined) {
    if (!isPlainObject(data.bingo)) {
      errors.push("bingo must be an object.");
    } else {
      checkUnknownKeys(data.bingo, ALLOWED_BINGO_KEYS, "bingo ", errors);
      validateString(data.bingo.title, "bingo.title", { min: 2, max: 80 }, errors);
      if (data.bingo.freeSpace !== undefined) {
        if (!isPlainObject(data.bingo.freeSpace)) {
          errors.push("bingo.freeSpace must be an object.");
        } else {
          checkUnknownKeys(data.bingo.freeSpace, ALLOWED_FREE_SPACE_KEYS, "bingo.freeSpace ", errors);
          validateString(data.bingo.freeSpace.label, "bingo.freeSpace.label", { min: 1, max: 32, required: true }, errors);
          validateString(data.bingo.freeSpace.emoji, "bingo.freeSpace.emoji", { min: 0, max: 16 }, errors);
        }
      }
      if (data.bingo.instructions !== undefined) {
        if (!Array.isArray(data.bingo.instructions) || data.bingo.instructions.length < 1 || data.bingo.instructions.length > 6) {
          errors.push("bingo.instructions must be an array of 1 to 6 strings.");
        } else {
          data.bingo.instructions.forEach((line, idx) => {
            validateString(line, `bingo.instructions[${idx}]`, { min: 3, max: 160, required: true }, errors);
          });
        }
      }
    }
  }

  if (data.metadata !== undefined) {
    if (!isPlainObject(data.metadata)) {
      errors.push("metadata must be an object.");
    } else {
      checkUnknownKeys(data.metadata, ALLOWED_METADATA_KEYS, "metadata ", errors);
      if (data.metadata.sourceUrl !== undefined && !isValidHttpUrl(data.metadata.sourceUrl)) {
        errors.push("metadata.sourceUrl must be a valid http(s) URL.");
      }
      if (data.metadata.lastVerified !== undefined) {
        if (typeof data.metadata.lastVerified !== "string" || !ISO_DATE_RE.test(data.metadata.lastVerified)) {
          errors.push("metadata.lastVerified must be an ISO date (YYYY-MM-DD).");
        } else {
          const parsed = new Date(`${data.metadata.lastVerified}T00:00:00Z`);
          if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== data.metadata.lastVerified) {
            errors.push(`metadata.lastVerified "${data.metadata.lastVerified}" is not a valid calendar date.`);
          }
        }
      }
      if (data.metadata.contributors !== undefined) {
        if (!Array.isArray(data.metadata.contributors)) {
          errors.push("metadata.contributors must be an array of strings.");
        } else {
          data.metadata.contributors.forEach((name, idx) => {
            validateString(name, `metadata.contributors[${idx}]`, { min: 1, max: 64, required: true }, errors);
          });
        }
      }
    }
  } else {
    warnings.push("Consider adding metadata.sourceUrl and metadata.lastVerified so contributors can refresh this venue later.");
  }

  if (!Array.isArray(data.items)) {
    errors.push("items is required and must be an array.");
  } else {
    if (data.items.length < MIN_VENUE_ITEMS) {
      errors.push(`items must contain at least ${MIN_VENUE_ITEMS} entries (found ${data.items.length}).`);
    }
    if (data.items.length > 500) {
      errors.push(`items must contain at most 500 entries (found ${data.items.length}).`);
    }

    const seenNames = new Map();
    data.items.forEach((item, index) => {
      if (!isPlainObject(item)) {
        errors.push(`items[${index}] must be an object.`);
        return;
      }
      checkUnknownKeys(item, ALLOWED_ITEM_KEYS, `items[${index}] `, errors);
      validateString(item.name, `items[${index}].name`, { min: 1, max: 60, required: true }, errors);
      validateString(item.emoji, `items[${index}].emoji`, { min: 1, max: 16 }, errors);
      if (item.image !== undefined && !isValidImageUrl(item.image)) {
        errors.push(`items[${index}].image must be a valid https:// URL or safe relative image path.`);
      }
      validateString(item.imageAlt, `items[${index}].imageAlt`, { min: 1, max: 140 }, errors);
      validateString(item.category, `items[${index}].category`, { min: 1, max: 40 }, errors);
      validateString(item.area, `items[${index}].area`, { min: 1, max: 60 }, errors);
      validateString(item.hint, `items[${index}].hint`, { min: 1, max: 120 }, errors);

      if (typeof item.name === "string") {
        const normalized = item.name.trim().toLowerCase();
        if (seenNames.has(normalized)) {
          errors.push(`items[${index}].name "${item.name}" duplicates items[${seenNames.get(normalized)}].`);
        } else {
          seenNames.set(normalized, index);
        }
        if (item.name.trim().length > 42) {
          warnings.push(`items[${index}].name "${item.name}" is over 42 chars and may wrap tightly in print cells.`);
        }
      }
    });
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Fill in domain defaults for optional fields so UI consumers never branch on venue type.
 */
export function normalizeVenue(raw) {
  const defaults = VENUE_TYPE_DEFAULTS[raw.type] || VENUE_TYPE_DEFAULTS.other;
  const itemLabel = {
    singular: raw.itemLabel?.singular || defaults.itemLabel.singular,
    plural: raw.itemLabel?.plural || defaults.itemLabel.plural,
  };
  const theme = {
    primary: raw.theme?.primary || defaults.theme.primary,
    accent: raw.theme?.accent || defaults.theme.accent,
    surface: raw.theme?.surface || defaults.theme.surface,
  };
  const emoji = raw.emoji || defaults.emoji;

  const items = raw.items.map((item) => ({
    name: item.name.trim(),
    emoji: item.emoji || emoji,
    image: item.image ? item.image.trim() : "",
    imageAlt: item.imageAlt ? item.imageAlt.trim() : item.name.trim(),
    category: item.category ? item.category.trim() : "General",
    area: item.area ? item.area.trim() : "",
    hint: item.hint ? item.hint.trim() : "",
  }));

  const categories = Array.from(new Set(items.map((item) => item.category))).sort((a, b) =>
    a.localeCompare(b),
  );

  return {
    id: raw.id,
    name: raw.name.trim(),
    type: raw.type,
    typeLabel: defaults.label,
    location: {
      city: raw.location.city.trim(),
      region: raw.location.region ? raw.location.region.trim() : "",
      country: raw.location.country.trim(),
    },
    website: raw.website || "",
    description: raw.description ? raw.description.trim() : "",
    emoji,
    image: raw.image ? raw.image.trim() : "",
    imageAlt: raw.imageAlt ? raw.imageAlt.trim() : raw.name.trim(),
    itemLabel,
    theme,
    bingo: {
      title: raw.bingo?.title || `${raw.name.trim().toUpperCase()} BINGO`,
      freeSpace: {
        label: raw.bingo?.freeSpace?.label || "FREE SPACE",
        emoji: raw.bingo?.freeSpace?.emoji || "",
      },
      customInstructions:
        Array.isArray(raw.bingo?.instructions) && raw.bingo.instructions.length > 0
          ? raw.bingo.instructions
          : null,
    },
    metadata: raw.metadata || {},
    categories,
    items,
  };
}

/**
 * Precompute normalized lowercase search fields once per venue so filtering
 * thousands of locations stays fast on every keystroke.
 */
export function createVenueSearchIndex(venues) {
  if (!Array.isArray(venues)) return [];
  return venues.map((venue) => {
    const defaults = VENUE_TYPE_DEFAULTS[venue.type] || VENUE_TYPE_DEFAULTS.other;
    const nameLower = String(venue.name || "").toLowerCase();
    const locationLower = [
      venue.location?.city || "",
      venue.location?.region || "",
      venue.location?.country || "",
    ]
      .join(" ")
      .toLowerCase();
    const searchText = [
      nameLower,
      String(venue.type || "").toLowerCase(),
      String(defaults.label || "").toLowerCase(),
      String(venue.description || "").toLowerCase(),
      locationLower,
      ...(venue.categories || []).map((c) => String(c).toLowerCase()),
    ].join(" ");

    return {
      venue,
      type: venue.type || "other",
      nameLower,
      locationLower,
      searchText,
    };
  });
}

/**
 * Filter and lightly rank a precomputed venue search index.
 * Multi-word queries require all tokens to match across any indexed field.
 */
export function searchIndexedVenues(index, { query = "", type = "all" } = {}) {
  if (!Array.isArray(index) || index.length === 0) return [];
  const normalizedQuery = String(query).trim().toLowerCase();
  const filterByType = Boolean(type && type !== "all");

  if (!normalizedQuery) {
    if (!filterByType) {
      return index.map((entry) => entry.venue);
    }
    const matches = [];
    for (const entry of index) {
      if (entry.type === type) {
        matches.push(entry.venue);
      }
    }
    return matches;
  }

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const rank0 = []; // Name starts with query
  const rank1 = []; // Name contains query
  const rank2 = []; // City/region/country contains query
  const rank3 = []; // Other multi-field/category/description match

  for (const entry of index) {
    if (filterByType && entry.type !== type) continue;

    let allMatch = true;
    for (const token of tokens) {
      if (!entry.searchText.includes(token)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    if (entry.nameLower.startsWith(normalizedQuery)) {
      rank0.push(entry.venue);
    } else if (entry.nameLower.includes(normalizedQuery)) {
      rank1.push(entry.venue);
    } else if (entry.locationLower.includes(normalizedQuery)) {
      rank2.push(entry.venue);
    } else {
      rank3.push(entry.venue);
    }
  }

  return [...rank0, ...rank1, ...rank2, ...rank3];
}

/**
 * Filter venue manifest entries by search query and venue type for the Explorer view.
 */
export function filterVenuesCatalog(venues, { query = "", type = "all" } = {}) {
  return searchIndexedVenues(createVenueSearchIndex(venues), { query, type });
}

/**
 * Slice a catalog array into incremental pages for lazy DOM rendering.
 */
export function paginateCatalog(
  items,
  { offset = 0, limit = DEFAULT_CATALOG_PAGE_SIZE } = {},
) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  const safeLimit =
    Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_CATALOG_PAGE_SIZE;
  const safeOffset =
    Number.isInteger(offset) && offset > 0 ? Math.min(offset, total) : 0;

  const slice = list.slice(safeOffset, safeOffset + safeLimit);
  const nextOffset = safeOffset + slice.length;

  return {
    items: slice,
    offset: safeOffset,
    limit: safeLimit,
    nextOffset,
    renderedCount: nextOffset,
    total,
    hasMore: nextOffset < total,
    remaining: Math.max(0, total - nextOffset),
  };
}

/**
 * Build card instructions adapted to the chosen grid size (uses venue overrides for 5x5).
 */
export function getCardInstructions(venue, gridSize = DEFAULT_GRID_SIZE) {
  if (gridSize === DEFAULT_GRID_SIZE && venue.bingo.customInstructions) {
    return venue.bingo.customInstructions;
  }
  const { hasFreeSpace } = getGridGeometry(gridSize);
  const lines = [
    `Look for each ${venue.itemLabel.singular} as you visit ${venue.name}`,
    `Mark off each ${venue.itemLabel.singular} you spot`,
    `Try to get ${gridSize} in a row (horizontal, vertical, or diagonal)`,
  ];
  if (hasFreeSpace) {
    lines.push("The FREE space is already marked for you!");
  }
  return lines;
}

/**
 * Format a venue location as "City, Region" (US) or "City, Region, Country".
 */
export function formatLocation(location) {
  if (!location) return "";
  if (location.region && (location.country === "US" || location.country === "USA")) {
    return `${location.city}, ${location.region}`;
  }
  return [location.city, location.region, location.country].filter(Boolean).join(", ");
}

/**
 * Strictly parse and bound sheetCount so empty, non-numeric, scientific notation ("1e1"),
 * float ("5.9"), or out-of-range inputs fail explicitly instead of bypassing NaN comparisons.
 */
export function parseSheetCount(rawValue, min = MIN_SHEET_COUNT, max = MAX_SHEET_COUNT) {
  const text = String(rawValue ?? "").trim();
  if (!/^\d+$/.test(text)) {
    return {
      ok: false,
      value: null,
      error: `Please enter a whole number between ${min} and ${max}.`,
    };
  }
  const value = Number.parseInt(text, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    return {
      ok: false,
      value: null,
      error: `Please enter a number between ${min} and ${max}.`,
    };
  }
  return { ok: true, value, error: null };
}

/**
 * Filter venue items by selected category names (empty array returns all items).
 */
export function filterItemsByCategories(items, selectedCategories) {
  if (!selectedCategories || selectedCategories.length === 0) {
    return items;
  }
  const allowed = new Set(selectedCategories);
  return items.filter((item) => allowed.has(item.category || "General"));
}

/**
 * Partial Fisher-Yates sample: O(count) swaps instead of shuffling the entire pool.
 */
export function sampleItems(items, count, rng = Math.random) {
  if (items.length < count) {
    throw new RangeError(`Need at least ${count} items to sample, received ${items.length}.`);
  }
  const pool = items.slice();
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}

/**
 * Generate N bingo cards for any supported gridSize (3, 4, or 5), deduplicating card layouts.
 */
export function generateBingoCards(
  items,
  sheetCount,
  { gridSize = DEFAULT_GRID_SIZE, freeSpace = { label: "FREE SPACE", emoji: "" }, rng = Math.random } = {},
) {
  const { hasFreeSpace, freeIndex, itemsNeeded } = getGridGeometry(gridSize);
  if (items.length < itemsNeeded) {
    throw new RangeError(
      `Need at least ${itemsNeeded} items for a ${gridSize}x${gridSize} grid, received ${items.length}.`,
    );
  }

  const seenSignatures = new Set();
  const maxAttemptsPerSheet = 12;
  const sheets = [];

  for (let sheetNumber = 1; sheetNumber <= sheetCount; sheetNumber += 1) {
    let chosen = null;
    for (let attempt = 0; attempt < maxAttemptsPerSheet; attempt += 1) {
      const candidate = sampleItems(items, itemsNeeded, rng);
      const signature = candidate.map((entry) => entry.name).join("\u001f");
      if (!seenSignatures.has(signature) || attempt === maxAttemptsPerSheet - 1) {
        seenSignatures.add(signature);
        chosen = candidate;
        break;
      }
    }

    const cells = chosen.slice();
    if (hasFreeSpace) {
      cells.splice(freeIndex, 0, {
        name: freeSpace.label || "FREE SPACE",
        emoji: freeSpace.emoji || "",
        image: "",
        imageAlt: "",
        special: true,
      });
    }

    sheets.push({ sheetNumber, gridSize, cells });
  }

  return sheets;
}

/**
 * Compute winning lines dynamically for any NxN bingo grid.
 */
export function getWinningLines(markedIndices, gridSize = DEFAULT_GRID_SIZE) {
  const marked = markedIndices instanceof Set ? markedIndices : new Set(markedIndices);
  const lines = [];

  for (let r = 0; r < gridSize; r += 1) {
    const row = [];
    const col = [];
    for (let c = 0; c < gridSize; c += 1) {
      row.push(r * gridSize + c);
      col.push(c * gridSize + r);
    }
    lines.push(row, col);
  }

  const diagMain = [];
  const diagAnti = [];
  for (let i = 0; i < gridSize; i += 1) {
    diagMain.push(i * gridSize + i);
    diagAnti.push(i * gridSize + (gridSize - 1 - i));
  }
  lines.push(diagMain, diagAnti);

  return lines.filter((line) => line.every((idx) => marked.has(idx)));
}

/**
 * Validate user input from the "Request My Zoo or Museum" form.
 */
export function validateVenueRequestForm(form) {
  const errors = [];
  const venueName = String(form?.venueName ?? "").trim();
  const venueType = String(form?.venueType ?? "").trim();
  const city = String(form?.city ?? "").trim();
  const region = String(form?.region ?? "").trim();
  const country = String(form?.country ?? "").trim() || "US";
  const website = String(form?.website ?? "").trim();
  const directoryUrl = String(form?.directoryUrl ?? "").trim();
  const notes = String(form?.notes ?? "").trim();

  if (venueName.length < 2 || venueName.length > 100) {
    errors.push("Please enter the venue name (2–100 characters).");
  }
  if (!VENUE_TYPES.includes(venueType)) {
    errors.push("Please choose a valid venue type.");
  }
  if (city.length < 1 || city.length > 80) {
    errors.push("Please enter the city.");
  }
  if (!website || !isValidHttpUrl(website)) {
    errors.push("Please enter a valid official website URL starting with https://.");
  }
  if (directoryUrl && !isValidHttpUrl(directoryUrl)) {
    errors.push("Animal/exhibit directory URL must start with https:// (or leave it blank).");
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { venueName, venueType, city, region, country, website, directoryUrl, notes },
  };
}

/**
 * Format a clean Markdown issue body for a venue request.
 */
export function formatVenueRequestMarkdown(data) {
  const defaults = VENUE_TYPE_DEFAULTS[data.venueType] || VENUE_TYPE_DEFAULTS.other;
  const location = formatLocation({ city: data.city, region: data.region, country: data.country });
  const lines = [
    "## Venue Request",
    "",
    `- **Venue name:** ${data.venueName}`,
    `- **Venue type:** ${defaults.label} (\`${data.venueType}\`)`,
    `- **Location:** ${location}`,
    `- **Official website:** ${data.website}`,
    `- **Exhibits / animals directory URL:** ${data.directoryUrl || "_Not provided_"}`,
  ];
  if (data.notes) {
    lines.push("", "## Notes / Must-Have Exhibits", "", data.notes);
  }
  lines.push("", "---", "_Submitted via Open Bingo's \"Request My Zoo or Museum\" form._");
  return lines.join("\n");
}

/**
 * Build a pre-filled GitHub New Issue URL with venue-request label and Issue Form field prefill.
 */
export function buildVenueRequestIssueUrl(
  data,
  {
    githubRepo = "goldsziggy/open-bingo",
    template = "request-venue.yml",
    labels = ["venue-request"],
  } = {},
) {
  if (!GITHUB_REPO_RE.test(githubRepo)) {
    throw new Error(`Invalid githubRepo "${githubRepo}".`);
  }
  const defaults = VENUE_TYPE_DEFAULTS[data.venueType] || VENUE_TYPE_DEFAULTS.other;
  const location = formatLocation({ city: data.city, region: data.region, country: data.country });
  const title = `[Venue Request] ${data.venueName} (${location})`;
  const body = formatVenueRequestMarkdown(data);

  const params = new URLSearchParams();
  if (template) {
    params.set("template", template);
  }
  params.set("title", title);
  if (Array.isArray(labels) && labels.length > 0) {
    params.set("labels", labels.join(","));
  }
  params.set("body", body);
  // Pre-fill GitHub Issue Form fields matching .github/ISSUE_TEMPLATE/request-venue.yml
  params.set("venue_name", data.venueName);
  params.set("venue_type", defaults.label);
  params.set("location", location);
  params.set("website", data.website);
  if (data.directoryUrl) {
    params.set("directory_url", data.directoryUrl);
  }
  if (data.notes) {
    params.set("notes", data.notes);
  }

  return `https://github.com/${githubRepo}/issues/new?${params.toString()}`;
}
