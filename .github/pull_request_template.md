## Venue Submission / Change Summary

- **Venue name:**
- **Venue type:** (zoo / museum / aquarium / botanical-garden / science-center / park / historic-site / other)
- **Location (City, Region, Country):**
- **Official source URL:**

## Checklist

- [ ] Added or updated `venues/<venue-slug>.json` matching the `id` field
- [ ] Verified at least 24 real, non-duplicate items against the venue's official website or guide
- [ ] Kept item names concise (ideally <= 42 characters) so they print cleanly in 5×5 cells
- [ ] Included `metadata.sourceUrl` and `metadata.lastVerified` (`YYYY-MM-DD`)
- [ ] Ran `node scripts/validate-venues.mjs --build-index` and committed the updated `venues/index.json`
- [ ] Previewed generated cards in the browser using a local HTTP server (`python3 -m http.server 8000`)
