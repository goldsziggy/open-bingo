#!/usr/bin/env node
/**
 * Validate community venue JSON files and build/verify venues/index.json.
 *
 * Usage:
 *   node scripts/validate-venues.mjs                # Validate all venues + check venues/index.json sync
 *   node scripts/validate-venues.mjs --build-index  # Validate all venues + regenerate venues/index.json
 *   node scripts/validate-venues.mjs path/to/v.json # Validate one or more specific JSON files
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeVenue, validateVenueData } from "../assets/bingo-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const VENUES_DIR = path.join(ROOT_DIR, "venues");
const INDEX_PATH = path.join(VENUES_DIR, "index.json");

const args = process.argv.slice(2);
const buildIndex = args.includes("--build-index");
const explicitFiles = args.filter((arg) => !arg.startsWith("--"));

function readJson(filePath) {
  const rawText = fs.readFileSync(filePath, "utf8");
  return JSON.parse(rawText);
}

function buildManifestEntry(venue, relPath) {
  const itemsWithImages = venue.items.filter((item) => Boolean(item.image)).length;
  const entry = {
    id: venue.id,
    name: venue.name,
    type: venue.type,
    location: venue.location,
    emoji: venue.emoji,
    description: venue.description,
    itemCount: venue.items.length,
    imageCount: itemsWithImages,
    categories: venue.categories,
    itemLabel: venue.itemLabel,
    path: relPath,
  };
  if (venue.image) {
    entry.image = venue.image;
  }
  return entry;
}

function validateFile(filePath, { enforceFilenameSlug = true } = {}) {
  const relPath = path.relative(ROOT_DIR, filePath).split(path.sep).join("/");
  let parsed;
  try {
    parsed = readJson(filePath);
  } catch (err) {
    return {
      relPath,
      valid: false,
      errors: [`Invalid JSON syntax: ${err.message}`],
      warnings: [],
      venue: null,
    };
  }

  const expectedId = enforceFilenameSlug ? path.basename(filePath, ".json") : undefined;
  const result = validateVenueData(parsed, expectedId);
  const venue = result.valid ? normalizeVenue(parsed) : null;
  return { relPath, ...result, venue };
}

function main() {
  let targetFiles;
  let fullRepoCheck = false;

  if (explicitFiles.length > 0) {
    targetFiles = explicitFiles.map((file) => path.resolve(process.cwd(), file));
  } else {
    fullRepoCheck = true;
    if (!fs.existsSync(VENUES_DIR)) {
      console.error("ERROR: venues/ directory does not exist.");
      process.exit(1);
    }
    targetFiles = fs
      .readdirSync(VENUES_DIR)
      .filter((name) => name.endsWith(".json") && name !== "index.json")
      .sort()
      .map((name) => path.join(VENUES_DIR, name));
  }

  if (targetFiles.length === 0) {
    console.error("ERROR: No venue JSON files found.");
    process.exit(1);
  }

  let hasErrors = false;
  const seenIds = new Map();
  const manifestVenues = [];

  for (const filePath of targetFiles) {
    const enforceSlug = path.dirname(filePath) === VENUES_DIR;
    const outcome = validateFile(filePath, { enforceFilenameSlug: enforceSlug });

    if (outcome.valid && outcome.venue) {
      if (seenIds.has(outcome.venue.id)) {
        outcome.valid = false;
        outcome.errors.push(
          `Duplicate venue id "${outcome.venue.id}" (already defined in ${seenIds.get(outcome.venue.id)}).`,
        );
      } else {
        seenIds.set(outcome.venue.id, outcome.relPath);
        manifestVenues.push(buildManifestEntry(outcome.venue, outcome.relPath));
      }
    }

    if (!outcome.valid) {
      hasErrors = true;
      console.error(`FAIL  ${outcome.relPath}`);
      for (const err of outcome.errors) {
        console.error(`  - ${err}`);
      }
    } else {
      const imgCount = outcome.venue.items.filter((i) => Boolean(i.image)).length;
      console.log(
        `OK    ${outcome.relPath} (${outcome.venue.name}: ${outcome.venue.items.length} ${outcome.venue.itemLabel.plural}, ${imgCount} photos, ${outcome.venue.categories.length} categories)`,
      );
    }

    for (const warning of outcome.warnings) {
      console.warn(`  WARN: ${warning}`);
    }
  }

  if (hasErrors) {
    process.exit(1);
  }

  if (fullRepoCheck) {
    manifestVenues.sort((a, b) => a.name.localeCompare(b.name));
    const expectedManifest = `${JSON.stringify(
      {
        generatedBy: "scripts/validate-venues.mjs",
        venues: manifestVenues,
      },
      null,
      2,
    )}\n`;

    if (buildIndex) {
      fs.writeFileSync(INDEX_PATH, expectedManifest, "utf8");
      console.log(`WROTE venues/index.json (${manifestVenues.length} venues)`);
    } else {
      const currentManifest = fs.existsSync(INDEX_PATH) ? fs.readFileSync(INDEX_PATH, "utf8") : "";
      if (currentManifest !== expectedManifest) {
        console.error(
          "FAIL  venues/index.json is out of date. Run: node scripts/validate-venues.mjs --build-index",
        );
        process.exit(1);
      }
      console.log(`OK    venues/index.json is in sync (${manifestVenues.length} venues)`);
    }
  }
}

main();
