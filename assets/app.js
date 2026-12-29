import {
  DEFAULT_CATALOG_PAGE_SIZE,
  DEFAULT_GRID_SIZE,
  MAX_SHEET_COUNT,
  MIN_SHEET_COUNT,
  VENUE_TYPE_DEFAULTS,
  buildVenueRequestIssueUrl,
  createVenueSearchIndex,
  filterItemsByCategories,
  formatLocation,
  formatVenueRequestMarkdown,
  generateBingoCards,
  getCardInstructions,
  getGridGeometry,
  getWinningLines,
  isValidHttpUrl,
  isValidImageUrl,
  normalizeVenue,
  paginateCatalog,
  parseSheetCount,
  searchIndexedVenues,
  validateVenueData,
  validateVenueRequestForm,
} from "./bingo-engine.js";

const MANIFEST_URL = "venues/index.json";
const SITE_CONFIG_URL = "assets/site-config.json";
const STORAGE_PREFIX = "openbingo:play:v1:";
const THEME_STORAGE_KEY = "openbingo:theme:v1";
const VALID_THEMES = new Set(["field-guide", "stickerbook", "editorial"]);
const MAX_VENUE_CACHE_ENTRIES = 50;
const SEARCH_DEBOUNCE_THRESHOLD = 50;
const SEARCH_DEBOUNCE_MS = 120;

const state = {
  view: "explore", // "explore" | "builder" | "request"
  mode: "play", // "play" | "print"
  theme: "field-guide",
  manifest: [],
  manifestById: new Map(),
  searchIndex: [],
  filteredVenues: [],
  renderedVenueCount: 0,
  venueSelectPopulated: false,
  catalogObserver: null,
  searchDebounceTimer: null,
  siteConfig: {
    siteName: "Open Bingo",
    defaultTheme: "field-guide",
    githubRepo: "goldsziggy/open-bingo",
    contributeUrl: "https://github.com/goldsziggy/open-bingo/blob/master/CONTRIBUTING.md",
    requestIssueTemplate: "request-venue.yml",
    requestIssueLabels: ["venue-request"],
    printSponsors: { enabled: false, images: [] },
  },
  venueCache: new Map(),
  venueInFlight: new Map(),
  activeVenue: null,
  exploreQuery: "",
  exploreType: "all",
  selectedCategories: new Set(),
  gridSize: DEFAULT_GRID_SIZE,
  sheetCount: 4,
  showImages: true,
  showAreas: true,
  includeNameLine: true,
  inkSaverPrint: true,
  generatedCards: [],
  activeMarked: new Set(),
  activePacketIndex: 0,
  showAllPacketSheets: false,
  lastRequestMarkdown: "",
};

const dom = {
  brandHomeLink: document.getElementById("brandHomeLink"),
  brandIcon: document.getElementById("brandIcon"),
  siteTitle: document.getElementById("siteTitle"),
  themeSelect: document.getElementById("themeSelect"),
  coffeeButton: document.getElementById("coffeeButton"),
  contributeLink: document.getElementById("contributeLink"),
  globalError: document.getElementById("globalError"),
  navTabs: Array.from(document.querySelectorAll("[data-nav]")),

  // Views
  exploreView: document.getElementById("exploreView"),
  builderView: document.getElementById("builderView"),
  requestView: document.getElementById("requestView"),

  // Explorer
  emptyRequestBtn: document.getElementById("emptyRequestBtn"),
  footerRequestBtn: document.getElementById("footerRequestBtn"),
  venueSearch: document.getElementById("venueSearch"),
  explorerSummary: document.getElementById("explorerSummary"),
  venueCardGrid: document.getElementById("venueCardGrid"),
  catalogLoadMore: document.getElementById("catalogLoadMore"),
  catalogCountLabel: document.getElementById("catalogCountLabel"),
  loadMoreVenuesBtn: document.getElementById("loadMoreVenuesBtn"),
  catalogSentinel: document.getElementById("catalogSentinel"),
  explorerEmpty: document.getElementById("explorerEmpty"),

  // Builder header
  backToExplorerBtn: document.getElementById("backToExplorerBtn"),
  builderVenueThumb: document.getElementById("builderVenueThumb"),
  builderVenueName: document.getElementById("builderVenueName"),
  builderVenueMeta: document.getElementById("builderVenueMeta"),
  venueWebsiteLink: document.getElementById("venueWebsiteLink"),
  printAllButton: document.getElementById("printAllButton"),
  printButtonLabel: document.getElementById("printButtonLabel"),

  // Builder controls
  builderForm: document.getElementById("builderForm"),
  venueSelect: document.getElementById("venueSelect"),
  modeButtons: Array.from(document.querySelectorAll("[data-mode]")),
  gridButtons: Array.from(document.querySelectorAll("[data-grid]")),
  sheetCountBlock: document.getElementById("sheetCountBlock"),
  presetButtons: Array.from(document.querySelectorAll("[data-sheets]")),
  decSheetsBtn: document.getElementById("decSheetsBtn"),
  incSheetsBtn: document.getElementById("incSheetsBtn"),
  sheetCount: document.getElementById("sheetCount"),
  showImagesToggle: document.getElementById("showImagesToggle"),
  showAreasToggle: document.getElementById("showAreasToggle"),
  nameLineRow: document.getElementById("nameLineRow"),
  nameLineToggle: document.getElementById("nameLineToggle"),
  inkSaverRow: document.getElementById("inkSaverRow"),
  inkSaverToggle: document.getElementById("inkSaverToggle"),
  categoryFieldset: document.getElementById("categoryFieldset"),
  categoryList: document.getElementById("categoryList"),
  clearCategoriesBtn: document.getElementById("clearCategoriesBtn"),
  poolInfo: document.getElementById("poolInfo"),
  formError: document.getElementById("formError"),
  generateButton: document.getElementById("generateButton"),
  generateButtonLabel: document.getElementById("generateButtonLabel"),

  // Stage
  playToolbar: document.getElementById("playToolbar"),
  playProgressBadge: document.getElementById("playProgressBadge"),
  playWinBadge: document.getElementById("playWinBadge"),
  playSavedHint: document.getElementById("playSavedHint"),
  clearStampsBtn: document.getElementById("clearStampsBtn"),
  switchToPrintBtn: document.getElementById("switchToPrintBtn"),
  printToolbar: document.getElementById("printToolbar"),
  packetSummaryBadge: document.getElementById("packetSummaryBadge"),
  packetPager: document.getElementById("packetPager"),
  prevSheetBtn: document.getElementById("prevSheetBtn"),
  nextSheetBtn: document.getElementById("nextSheetBtn"),
  sheetPagerLabel: document.getElementById("sheetPagerLabel"),
  toggleAllSheetsBtn: document.getElementById("toggleAllSheetsBtn"),
  stagePrintBtn: document.getElementById("stagePrintBtn"),
  generationStatus: document.getElementById("generationStatus"),
  bingoContainer: document.getElementById("bingoContainer"),

  // Request view
  requestBackBtn: document.getElementById("requestBackBtn"),
  requestVenueForm: document.getElementById("requestVenueForm"),
  reqVenueName: document.getElementById("reqVenueName"),
  reqVenueType: document.getElementById("reqVenueType"),
  reqCity: document.getElementById("reqCity"),
  reqRegion: document.getElementById("reqRegion"),
  reqCountry: document.getElementById("reqCountry"),
  reqWebsite: document.getElementById("reqWebsite"),
  reqDirectoryUrl: document.getElementById("reqDirectoryUrl"),
  reqNotes: document.getElementById("reqNotes"),
  requestError: document.getElementById("requestError"),
  requestResult: document.getElementById("requestResult"),
  requestMetaLine: document.getElementById("requestMetaLine"),
  requestLabelBadge: document.getElementById("requestLabelBadge"),
  requestPreview: document.getElementById("requestPreview"),
  openGithubIssueLink: document.getElementById("openGithubIssueLink"),
  copyRequestBtn: document.getElementById("copyRequestBtn"),
  copyConfirm: document.getElementById("copyConfirm"),
};

function showGlobalError(message) {
  dom.globalError.textContent = message;
  dom.globalError.hidden = false;
}

function clearGlobalError() {
  dom.globalError.textContent = "";
  dom.globalError.hidden = true;
}

function showFormError(message) {
  dom.formError.textContent = message;
  dom.formError.hidden = false;
}

function clearFormError() {
  dom.formError.textContent = "";
  dom.formError.hidden = true;
}

function applyUiTheme(themeName, { persist = true } = {}) {
  const chosen = VALID_THEMES.has(themeName) ? themeName : "field-guide";
  state.theme = chosen;
  document.documentElement.dataset.theme = chosen;
  dom.themeSelect.value = chosen;
  if (persist) {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, chosen);
    } catch {
      // Ignore storage restrictions.
    }
  }
}

function applyVenueAccent(theme) {
  const root = document.documentElement.style;
  root.setProperty("--venue-primary", theme.primary);
  root.setProperty("--venue-accent", theme.accent);
  root.setProperty("--venue-surface", theme.surface);
}

/**
 * Mount a photo inside a container with zero-flash automatic emoji fallback.
 * Emoji stays visible until the image genuinely loads; broken/blocked images remove themselves silently.
 */
function populatePhotoWithEmojiFallback(
  container,
  { image, imageAlt = "", emoji, emojiClass = "media-fallback-emoji", imgClass = "" },
) {
  container.classList.remove("has-photo");
  container.replaceChildren();

  const fallback = document.createElement("span");
  fallback.className = emojiClass;
  fallback.setAttribute("aria-hidden", "true");
  fallback.textContent = emoji;
  container.appendChild(fallback);

  if (image && isValidImageUrl(image)) {
    const img = document.createElement("img");
    if (imgClass) img.className = imgClass;
    img.src = image;
    img.alt = imageAlt;
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener(
      "load",
      () => {
        if (img.naturalWidth > 0) {
          container.classList.add("has-photo");
        }
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        img.remove();
        container.classList.remove("has-photo");
      },
      { once: true },
    );
    container.appendChild(img);
  }
}

function syncUrlState() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("venue");
    url.searchParams.delete("view");
    url.searchParams.delete("mode");

    if (state.view === "builder" && state.activeVenue) {
      url.searchParams.set("venue", state.activeVenue.id);
      if (state.mode === "print") {
        url.searchParams.set("mode", "print");
      }
    } else if (state.view === "request") {
      url.searchParams.set("view", "request");
    }

    window.history.replaceState(null, "", url.toString());
  } catch {
    // Ignore history restrictions on non-HTTP origins.
  }
}

function setView(viewName, { syncUrl = true } = {}) {
  clearGlobalError();
  state.view = viewName;
  dom.exploreView.hidden = viewName !== "explore";
  dom.builderView.hidden = viewName !== "builder";
  dom.requestView.hidden = viewName !== "request";

  if (viewName !== "builder" && dom.brandIcon) {
    dom.brandIcon.textContent = "B";
  }

  if (viewName === "explore") {
    syncCatalogObserver(state.renderedVenueCount < state.filteredVenues.length);
  } else {
    disconnectCatalogObserver();
  }

  dom.navTabs.forEach((tab) => {
    const active = tab.dataset.nav === viewName;
    tab.classList.toggle("is-active", active);
    if (active) {
      tab.setAttribute("aria-current", "page");
    } else {
      tab.removeAttribute("aria-current");
    }
  });

  if (syncUrl) {
    syncUrlState();
  }
}

/* ==================== EXPLORER VIEW (LAZY BATCHED RENDERING) ==================== */

function disconnectCatalogObserver() {
  if (state.catalogObserver) {
    state.catalogObserver.disconnect();
  }
}

function syncCatalogObserver(hasMore) {
  if (!hasMore || state.view !== "explore" || !dom.catalogSentinel) {
    disconnectCatalogObserver();
    return;
  }
  if (typeof IntersectionObserver !== "function") {
    return;
  }
  if (!state.catalogObserver) {
    state.catalogObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          appendNextVenueBatch();
        }
      },
      { rootMargin: "320px 0px" },
    );
  }
  // Re-observing guarantees an immediate check on very tall viewports.
  state.catalogObserver.unobserve(dom.catalogSentinel);
  state.catalogObserver.observe(dom.catalogSentinel);
}

function buildVenueCardElement(venue) {
  const defaults = VENUE_TYPE_DEFAULTS[venue.type] || VENUE_TYPE_DEFAULTS.other;
  const plural = venue.itemLabel?.plural || defaults.itemLabel.plural;
  const locationText = formatLocation(venue.location);
  const metaText = locationText
    ? `${locationText} · ${venue.itemCount} ${plural}`
    : `${venue.itemCount} ${plural}`;

  const card = document.createElement("button");
  card.type = "button";
  card.className = "venue-card";
  card.dataset.venueId = venue.id;
  card.setAttribute("aria-label", `${venue.name}, ${metaText}. Play or print bingo.`);

  const media = document.createElement("span");
  media.className = "venue-card-media";
  populatePhotoWithEmojiFallback(media, {
    image: venue.image || "",
    imageAlt: "",
    emoji: venue.emoji || defaults.emoji,
  });

  const body = document.createElement("span");
  body.className = "venue-card-body";

  const headerGroup = document.createElement("span");
  headerGroup.className = "venue-card-heading";

  const title = document.createElement("span");
  title.className = "venue-card-title";
  title.textContent = venue.name;

  const meta = document.createElement("span");
  meta.className = "venue-card-loc";
  meta.textContent = metaText;

  headerGroup.append(title, meta);

  const footer = document.createElement("span");
  footer.className = "venue-card-footer";

  const actionLabel = document.createElement("span");
  actionLabel.textContent = "Play or print";

  const arrow = document.createElement("span");
  arrow.className = "venue-card-arrow";
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "→";

  footer.append(actionLabel, arrow);
  body.append(headerGroup, footer);
  card.append(media, body);
  return card;
}

function appendNextVenueBatch() {
  const page = paginateCatalog(state.filteredVenues, {
    offset: state.renderedVenueCount,
    limit: DEFAULT_CATALOG_PAGE_SIZE,
  });

  if (page.items.length > 0) {
    const fragment = document.createDocumentFragment();
    for (const venue of page.items) {
      fragment.appendChild(buildVenueCardElement(venue));
    }
    dom.venueCardGrid.appendChild(fragment);
  }

  state.renderedVenueCount = page.renderedCount;

  if (dom.catalogLoadMore) {
    dom.catalogLoadMore.hidden = !page.hasMore;
  }
  if (dom.catalogCountLabel && page.hasMore) {
    dom.catalogCountLabel.textContent = `Showing ${page.renderedCount.toLocaleString()} of ${page.total.toLocaleString()} venues`;
  }
  if (dom.loadMoreVenuesBtn && page.hasMore) {
    const nextBatch = Math.min(page.remaining, DEFAULT_CATALOG_PAGE_SIZE);
    dom.loadMoreVenuesBtn.textContent = `Show ${nextBatch} more`;
  }

  syncCatalogObserver(page.hasMore);
}

function renderExplorer() {
  const visible = searchIndexedVenues(state.searchIndex, {
    query: state.exploreQuery,
    type: state.exploreType,
  });

  state.filteredVenues = visible;
  state.renderedVenueCount = 0;

  if (dom.explorerSummary) {
    dom.explorerSummary.textContent = `Showing ${visible.length} of ${state.manifest.length} venues.`;
  }

  dom.explorerEmpty.hidden = visible.length > 0;
  dom.venueCardGrid.replaceChildren();

  if (visible.length === 0) {
    if (dom.catalogLoadMore) dom.catalogLoadMore.hidden = true;
    disconnectCatalogObserver();
    return;
  }

  appendNextVenueBatch();
}

/* ==================== BUILDER & STORAGE ==================== */

function getPlayStorageKey(venueId, gridSize) {
  return `${STORAGE_PREFIX}${venueId}:${gridSize}`;
}

function savePlayState(venue, card, markedSet) {
  if (!venue || !card) return;
  try {
    const payload = {
      savedAt: Date.now(),
      gridSize: card.gridSize,
      cellNames: card.cells.map((c) => (c.special ? "__FREE__" : c.name)),
      marked: Array.from(markedSet),
    };
    window.localStorage.setItem(getPlayStorageKey(venue.id, card.gridSize), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

function loadPlayState(venue, gridSize) {
  if (!venue) return null;
  try {
    const raw = window.localStorage.getItem(getPlayStorageKey(venue.id, gridSize));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const { totalCells, hasFreeSpace, freeIndex } = getGridGeometry(gridSize);
    if (!Array.isArray(parsed.cellNames) || parsed.cellNames.length !== totalCells) return null;

    const byName = new Map(venue.items.map((item) => [item.name, item]));
    const cells = [];
    for (let i = 0; i < totalCells; i += 1) {
      const name = parsed.cellNames[i];
      if (hasFreeSpace && i === freeIndex && name === "__FREE__") {
        cells.push({
          name: venue.bingo.freeSpace.label || "FREE SPACE",
          emoji: venue.bingo.freeSpace.emoji || "",
          image: "",
          imageAlt: "",
          special: true,
        });
      } else if (byName.has(name)) {
        cells.push(byName.get(name));
      } else {
        return null;
      }
    }

    const marked = new Set(
      (Array.isArray(parsed.marked) ? parsed.marked : []).filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < totalCells,
      ),
    );
    if (hasFreeSpace) marked.add(freeIndex);

    return { card: { sheetNumber: 1, gridSize, cells }, marked };
  } catch {
    return null;
  }
}

function ensureVenueSelectPopulated() {
  if (state.venueSelectPopulated) return;
  const fragment = document.createDocumentFragment();
  for (const venue of state.manifest) {
    const opt = document.createElement("option");
    opt.value = venue.id;
    opt.textContent = `${venue.emoji} ${venue.name} — ${formatLocation(venue.location)} (${venue.itemCount})`;
    fragment.appendChild(opt);
  }
  dom.venueSelect.replaceChildren(fragment);
  state.venueSelectPopulated = true;
  if (state.activeVenue) {
    dom.venueSelect.value = state.activeVenue.id;
  }
}

function getFilteredPool() {
  if (!state.activeVenue) return [];
  return filterItemsByCategories(state.activeVenue.items, Array.from(state.selectedCategories));
}

function renderPoolInfo() {
  const venue = state.activeVenue;
  if (!venue) return;
  const pool = getFilteredPool();
  const { itemsNeeded } = getGridGeometry(state.gridSize);

  if (pool.length < itemsNeeded) {
    dom.poolInfo.textContent = `Only ${pool.length} matching ${venue.itemLabel.plural}; need at least ${itemsNeeded} for ${state.gridSize}×${state.gridSize}. Uncheck a category or choose a smaller grid.`;
  } else {
    dom.poolInfo.textContent = `${pool.length} ${venue.itemLabel.plural} in pool for ${state.gridSize}×${state.gridSize} cards (${itemsNeeded} squares per card).`;
  }
}

function renderCategories(venue) {
  dom.categoryList.replaceChildren();
  state.selectedCategories.clear();
  dom.clearCategoriesBtn.hidden = true;

  if (venue.categories.length <= 1) {
    dom.categoryFieldset.hidden = true;
    return;
  }

  const counts = new Map();
  for (const item of venue.items) {
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }

  const fragment = document.createDocumentFragment();
  for (const category of venue.categories) {
    const label = document.createElement("label");
    label.className = "category-chip";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = category;
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.selectedCategories.add(category);
      } else {
        state.selectedCategories.delete(category);
      }
      dom.clearCategoriesBtn.hidden = state.selectedCategories.size === 0;
      clearFormError();
      renderPoolInfo();
      regenerateWorkspace({ forceFresh: true });
    });

    const span = document.createElement("span");
    span.textContent = `${category} (${counts.get(category) || 0})`;
    label.append(checkbox, span);
    fragment.appendChild(label);
  }

  dom.categoryList.appendChild(fragment);
  dom.categoryFieldset.hidden = false;
}

function syncModeControls() {
  const isPrint = state.mode === "print";
  dom.modeButtons.forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  dom.sheetCountBlock.hidden = !isPrint;
  dom.nameLineRow.hidden = !isPrint;
  dom.inkSaverRow.hidden = !isPrint;
  dom.playToolbar.hidden = isPrint;
  dom.printToolbar.hidden = !isPrint;
  dom.generateButtonLabel.textContent = isPrint
    ? `Generate ${state.sheetCount} Random ${state.sheetCount === 1 ? "Sheet" : "Sheets"}`
    : "Shuffle Fresh Card";

  document.body.classList.toggle("print-ink-saver", state.inkSaverPrint);
  syncPresetHighlights();
}

function syncGridControls() {
  dom.gridButtons.forEach((btn) => {
    const active = Number(btn.dataset.grid) === state.gridSize;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function syncPresetHighlights() {
  dom.presetButtons.forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.dataset.sheets) === state.sheetCount);
  });
}

function createSponsorFooter() {
  const sponsors = state.siteConfig?.printSponsors;
  if (!sponsors || sponsors.enabled !== true || !Array.isArray(sponsors.images) || sponsors.images.length === 0) {
    return null;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "sponsored-by";

  if (sponsors.label) {
    const label = document.createElement("p");
    label.textContent = sponsors.label;
    wrapper.appendChild(label);
  }

  for (const imgSpec of sponsors.images) {
    if (typeof imgSpec.src !== "string" || !isValidImageUrl(imgSpec.src)) continue;
    const img = document.createElement("img");
    img.src = imgSpec.src;
    img.alt = typeof imgSpec.alt === "string" ? imgSpec.alt : "";
    img.loading = "lazy";
    img.decoding = "async";
    if (Number.isInteger(imgSpec.width) && Number.isInteger(imgSpec.height)) {
      img.width = imgSpec.width;
      img.height = imgSpec.height;
    }
    wrapper.appendChild(img);
  }

  return wrapper;
}

function createBingoSheetElement(card, venue, { interactive = true, initialMarked = null } = {}) {
  const sheet = document.createElement("article");
  sheet.className = "bingo-sheet";
  sheet.style.setProperty("--grid-size", String(card.gridSize));

  const header = document.createElement("div");
  header.className = "bingo-header";

  const eyebrow = document.createElement("div");
  eyebrow.className = "bingo-eyebrow";
  eyebrow.textContent = `Open Bingo • ${venue.typeLabel} Edition`;

  const title = document.createElement("h3");
  title.className = "bingo-title";
  title.textContent = venue.bingo.title;

  const meta = document.createElement("div");
  meta.className = "sheet-meta";

  const sheetNum = document.createElement("span");
  sheetNum.textContent =
    state.mode === "print"
      ? `Sheet #${card.sheetNumber} of ${state.generatedCards.length} • ${formatLocation(venue.location)}`
      : `${formatLocation(venue.location)} • ${card.gridSize}×${card.gridSize}`;

  const winBadge = document.createElement("span");
  winBadge.className = "bingo-win-badge";
  winBadge.textContent = "🎉 BINGO!";
  winBadge.hidden = true;

  meta.append(sheetNum, winBadge);
  header.append(eyebrow, title, meta);
  sheet.appendChild(header);

  if (state.mode === "print" && state.includeNameLine) {
    const playerLine = document.createElement("div");
    playerLine.className = "sheet-player-line";
    const nameLbl = document.createElement("span");
    nameLbl.textContent = "Explorer Name:";
    const blank = document.createElement("span");
    blank.className = "player-blank";
    playerLine.append(nameLbl, blank);
    sheet.appendChild(playerLine);
  }

  if (card.gridSize === 5) {
    const letters = document.createElement("div");
    letters.className = "bingo-letters";
    letters.setAttribute("aria-hidden", "true");
    for (const ch of ["B", "I", "N", "G", "O"]) {
      const span = document.createElement("span");
      span.className = "bingo-letter-cell";
      span.textContent = ch;
      letters.appendChild(span);
    }
    sheet.appendChild(letters);
  }

  const grid = document.createElement("div");
  grid.className = "bingo-grid";
  grid.setAttribute("role", "grid");
  grid.setAttribute("aria-label", `${venue.name} Bingo Sheet ${card.sheetNumber}`);

  const marked = initialMarked ? new Set(initialMarked) : new Set();
  const cellButtons = [];

  const updateWinState = () => {
    const winningLines = getWinningLines(marked, card.gridSize);
    const winningCells = new Set(winningLines.flat());
    cellButtons.forEach((btn, idx) => {
      btn.classList.toggle("is-winning", winningCells.has(idx));
    });
    const hasWin = winningLines.length > 0;
    winBadge.hidden = !hasWin;

    if (state.mode === "play") {
      state.activeMarked = new Set(marked);
      dom.playProgressBadge.textContent = `${marked.size} / ${card.cells.length} spotted`;
      dom.playWinBadge.hidden = !hasWin;
      savePlayState(venue, card, marked);
    }
  };

  card.cells.forEach((cell, index) => {
    const button = document.createElement("button");
    button.type = "button";
    const isMarked = cell.special || marked.has(index);
    if (isMarked) marked.add(index);

    button.className = cell.special
      ? "bingo-cell free is-marked"
      : isMarked
        ? "bingo-cell is-marked"
        : "bingo-cell";
    button.setAttribute("aria-pressed", String(isMarked));
    button.dataset.index = String(index + 1).padStart(2, "0");

    if (!cell.special) {
      const media = document.createElement("span");
      media.className = "cell-media";
      populatePhotoWithEmojiFallback(media, {
        image: state.showImages ? cell.image : "",
        imageAlt: "",
        emoji: cell.emoji || venue.emoji,
        emojiClass: "item-icon",
        imgClass: "cell-photo",
      });
      button.appendChild(media);
    } else if (cell.emoji) {
      const icon = document.createElement("span");
      icon.className = "item-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = cell.emoji;
      button.appendChild(icon);
    }

    const nameEl = document.createElement("span");
    nameEl.className = "item-name";
    nameEl.textContent = cell.name;
    button.appendChild(nameEl);

    if (state.showAreas && cell.area) {
      const areaEl = document.createElement("span");
      areaEl.className = "item-area";
      areaEl.textContent = cell.area;
      button.appendChild(areaEl);
    }

    if (cell.area || cell.hint) {
      button.title = [cell.area, cell.hint].filter(Boolean).join(" — ");
    }

    if (interactive && !cell.special) {
      button.addEventListener("click", () => {
        const next = !marked.has(index);
        if (next) marked.add(index);
        else marked.delete(index);
        button.classList.toggle("is-marked", next);
        button.setAttribute("aria-pressed", String(next));
        updateWinState();
      });
    }

    cellButtons.push(button);
    grid.appendChild(button);
  });

  updateWinState();

  const instructionsBox = document.createElement("div");
  instructionsBox.className = "instructions";

  const instructionsTitle = document.createElement("h4");
  instructionsTitle.textContent = "How to Play:";

  const instructionsList = document.createElement("ul");
  for (const line of getCardInstructions(venue, card.gridSize)) {
    const li = document.createElement("li");
    li.textContent = line;
    instructionsList.appendChild(li);
  }
  instructionsBox.append(instructionsTitle, instructionsList);

  sheet.append(grid, instructionsBox);

  const sponsorFooter = createSponsorFooter();
  if (sponsorFooter) {
    sheet.appendChild(sponsorFooter);
  }

  return sheet;
}

function updatePacketVisibility() {
  const total = state.generatedCards.length;
  const sheetEls = Array.from(dom.bingoContainer.querySelectorAll(".bingo-sheet"));

  dom.packetSummaryBadge.textContent = `${total} unique ${total === 1 ? "sheet" : "sheets"} ready`;
  dom.printButtonLabel.textContent = total > 1 ? `Print All ${total} Sheets` : "Print Sheet";
  dom.stagePrintBtn.textContent = total > 1 ? `🖨️ Print All ${total}` : "🖨️ Print Sheet";

  if (state.mode !== "print") {
    sheetEls.forEach((el) => el.classList.remove("is-screen-hidden"));
    return;
  }

  dom.packetPager.hidden = total <= 1 || state.showAllPacketSheets;
  dom.toggleAllSheetsBtn.hidden = total <= 1;
  dom.toggleAllSheetsBtn.textContent = state.showAllPacketSheets
    ? "Browse 1-by-1"
    : `Show all ${total} sheets`;

  if (state.showAllPacketSheets || total <= 1) {
    sheetEls.forEach((el) => el.classList.remove("is-screen-hidden"));
  } else {
    state.activePacketIndex = Math.max(0, Math.min(total - 1, state.activePacketIndex));
    dom.sheetPagerLabel.textContent = `Sheet ${state.activePacketIndex + 1} of ${total}`;
    dom.prevSheetBtn.disabled = state.activePacketIndex === 0;
    dom.nextSheetBtn.disabled = state.activePacketIndex >= total - 1;
    sheetEls.forEach((el, idx) => {
      el.classList.toggle("is-screen-hidden", idx !== state.activePacketIndex);
    });
  }
}

function renderGeneratedSheets() {
  const venue = state.activeVenue;
  if (!venue || state.generatedCards.length === 0) {
    dom.bingoContainer.replaceChildren();
    dom.printAllButton.hidden = true;
    document.body.classList.remove("has-sheets");
    return;
  }

  const fragment = document.createDocumentFragment();
  state.generatedCards.forEach((card, idx) => {
    const initialMarked = state.mode === "play" && idx === 0 ? state.activeMarked : null;
    fragment.appendChild(
      createBingoSheetElement(card, venue, {
        interactive: true,
        initialMarked,
      }),
    );
  });

  dom.bingoContainer.replaceChildren(fragment);
  dom.printAllButton.hidden = false;
  document.body.classList.add("has-sheets");
  updatePacketVisibility();
}

function regenerateWorkspace({ forceFresh = false } = {}) {
  clearFormError();
  const venue = state.activeVenue;
  if (!venue) return false;

  const pool = getFilteredPool();
  const { itemsNeeded } = getGridGeometry(state.gridSize);

  if (pool.length < itemsNeeded) {
    state.generatedCards = [];
    renderGeneratedSheets();
    showFormError(
      `${venue.name} has ${pool.length} matching ${venue.itemLabel.plural}, but a ${state.gridSize}×${state.gridSize} card needs at least ${itemsNeeded}.`,
    );
    return false;
  }

  if (state.mode === "play") {
    if (!forceFresh && state.selectedCategories.size === 0) {
      const restored = loadPlayState(venue, state.gridSize);
      if (restored) {
        state.generatedCards = [restored.card];
        state.activeMarked = restored.marked;
        renderGeneratedSheets();
        return true;
      }
    }
    state.generatedCards = generateBingoCards(pool, 1, {
      gridSize: state.gridSize,
      freeSpace: venue.bingo.freeSpace,
    });
    state.activeMarked = new Set();
    renderGeneratedSheets();
    dom.generationStatus.textContent = `Ready to play ${venue.name} ${state.gridSize}×${state.gridSize} bingo.`;
    return true;
  }

  const parsedCount = parseSheetCount(dom.sheetCount.value, MIN_SHEET_COUNT, MAX_SHEET_COUNT);
  if (!parsedCount.ok) {
    showFormError(parsedCount.error);
    dom.sheetCount.focus();
    return false;
  }

  state.sheetCount = parsedCount.value;
  syncModeControls();
  state.activePacketIndex = 0;
  state.generatedCards = generateBingoCards(pool, state.sheetCount, {
    gridSize: state.gridSize,
    freeSpace: venue.bingo.freeSpace,
  });
  renderGeneratedSheets();
  dom.generationStatus.textContent = `Generated ${state.generatedCards.length} unique ${venue.name} bingo sheets ready to print.`;
  return true;
}

function cacheVenueLru(venueId, venue) {
  if (state.venueCache.has(venueId)) {
    state.venueCache.delete(venueId);
  }
  state.venueCache.set(venueId, venue);
  while (state.venueCache.size > MAX_VENUE_CACHE_ENTRIES) {
    const oldestKey = state.venueCache.keys().next().value;
    state.venueCache.delete(oldestKey);
  }
}

async function fetchVenueById(venueId) {
  if (state.venueCache.has(venueId)) {
    const cached = state.venueCache.get(venueId);
    cacheVenueLru(venueId, cached);
    return cached;
  }

  if (state.venueInFlight.has(venueId)) {
    return state.venueInFlight.get(venueId);
  }

  const entry = state.manifestById.get(venueId);
  if (!entry) {
    throw new Error(`Venue "${venueId}" was not found in the catalog.`);
  }

  const pending = (async () => {
    const response = await fetch(entry.path);
    if (!response.ok) {
      throw new Error(`Failed to load ${entry.name} (${response.status}).`);
    }

    const raw = await response.json();
    const validation = validateVenueData(raw, entry.id);
    if (!validation.valid) {
      throw new Error(`Venue data for ${entry.name} is invalid: ${validation.errors[0]}`);
    }

    const normalized = normalizeVenue(raw);
    cacheVenueLru(venueId, normalized);
    return normalized;
  })();

  state.venueInFlight.set(venueId, pending);
  try {
    return await pending;
  } finally {
    state.venueInFlight.delete(venueId);
  }
}

function setActiveVenue(venue, { mode = state.mode, syncUrl = true } = {}) {
  state.activeVenue = venue;
  state.mode = mode;
  applyVenueAccent(venue.theme);
  ensureVenueSelectPopulated();

  dom.brandIcon.textContent = venue.emoji;
  dom.builderVenueName.textContent = venue.name;
  dom.builderVenueMeta.textContent = `${formatLocation(venue.location)} • ${venue.items.length} ${venue.itemLabel.plural}`;
  populatePhotoWithEmojiFallback(dom.builderVenueThumb, {
    image: venue.image,
    imageAlt: "",
    emoji: venue.emoji,
  });

  if (venue.website && isValidHttpUrl(venue.website)) {
    dom.venueWebsiteLink.href = venue.website;
    dom.venueWebsiteLink.hidden = false;
  } else {
    dom.venueWebsiteLink.hidden = true;
  }

  if (dom.venueSelect.querySelector(`option[value="${CSS.escape(venue.id)}"]`)) {
    dom.venueSelect.value = venue.id;
  }

  renderCategories(venue);
  renderPoolInfo();
  syncGridControls();
  syncModeControls();
  regenerateWorkspace({ forceFresh: false });

  if (syncUrl) {
    syncUrlState();
  }
}

async function openVenueInBuilder(venueId, mode = "play") {
  clearGlobalError();
  clearFormError();
  try {
    const venue = await fetchVenueById(venueId);
    setView("builder", { syncUrl: false });
    setActiveVenue(venue, { mode, syncUrl: true });
  } catch (err) {
    if (state.activeVenue) {
      dom.venueSelect.value = state.activeVenue.id;
    }
    if (state.view === "builder") {
      showFormError(err.message);
    } else {
      showGlobalError(err.message);
    }
  }
}

async function ensureImagesReadyForPrint() {
  const images = Array.from(dom.bingoContainer.querySelectorAll("img"));
  if (images.length === 0) return;

  const pending = [];
  for (const img of images) {
    img.loading = "eager";
    if (!img.complete) {
      pending.push(
        new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        }),
      );
    }
  }

  if (pending.length > 0) {
    await Promise.race([
      Promise.all(pending),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }
}

async function triggerPrint() {
  await ensureImagesReadyForPrint();
  window.print();
}

/* ==================== REQUEST MY ZOO OR MUSEUM ==================== */

function handleRequestSubmit(event) {
  event.preventDefault();
  dom.requestError.hidden = true;
  dom.copyConfirm.textContent = "";

  const result = validateVenueRequestForm({
    venueName: dom.reqVenueName.value,
    venueType: dom.reqVenueType.value,
    city: dom.reqCity.value,
    region: dom.reqRegion.value,
    country: dom.reqCountry.value,
    website: dom.reqWebsite.value,
    directoryUrl: dom.reqDirectoryUrl.value,
    notes: dom.reqNotes.value,
  });

  if (!result.valid) {
    dom.requestError.textContent = result.errors.join(" ");
    dom.requestError.hidden = false;
    dom.requestResult.hidden = true;
    return;
  }

  const repo = state.siteConfig.githubRepo || "goldsziggy/open-bingo";
  const labels = Array.isArray(state.siteConfig.requestIssueLabels)
    ? state.siteConfig.requestIssueLabels
    : ["venue-request"];
  const template = state.siteConfig.requestIssueTemplate || "request-venue.yml";

  const markdown = formatVenueRequestMarkdown(result.data);
  const issueUrl = buildVenueRequestIssueUrl(result.data, {
    githubRepo: repo,
    template,
    labels,
  });

  state.lastRequestMarkdown = markdown;
  dom.requestMetaLine.textContent = `Opens a pre-filled issue on github.com/${repo}`;
  dom.requestLabelBadge.textContent = labels.join(", ");
  dom.requestPreview.textContent = markdown;
  dom.openGithubIssueLink.href = issueUrl;
  dom.requestResult.hidden = false;
}

/* ==================== BOOTSTRAP ==================== */

function resolveInitialTheme(defaultTheme = "field-guide") {
  const urlTheme = new URLSearchParams(window.location.search).get("theme");
  if (urlTheme && VALID_THEMES.has(urlTheme)) return urlTheme;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored && VALID_THEMES.has(stored)) return stored;
  } catch {
    // Ignore storage restrictions.
  }
  return VALID_THEMES.has(defaultTheme) ? defaultTheme : "field-guide";
}

async function loadSiteConfig() {
  try {
    const response = await fetch(SITE_CONFIG_URL);
    if (!response.ok) return;
    const config = await response.json();
    state.siteConfig = { ...state.siteConfig, ...config };

    if (typeof config.siteName === "string" && config.siteName.trim()) {
      dom.siteTitle.textContent = config.siteName.trim();
    }
    if (dom.contributeLink && isValidHttpUrl(config.contributeUrl)) {
      dom.contributeLink.href = config.contributeUrl;
    }
    if (dom.coffeeButton) {
      if (config.supportLink && isValidHttpUrl(config.supportLink.url)) {
        dom.coffeeButton.href = config.supportLink.url;
        if (typeof config.supportLink.label === "string" && config.supportLink.label.trim()) {
          dom.coffeeButton.textContent = config.supportLink.label.trim();
        }
      } else if (config.supportLink === null) {
        dom.coffeeButton.hidden = true;
      }
    }
  } catch {
    // Non-fatal: defaults remain active.
  }
}

function wireEvents() {
  dom.themeSelect.addEventListener("change", () => {
    applyUiTheme(dom.themeSelect.value, { persist: true });
  });

  dom.brandHomeLink.addEventListener("click", (e) => {
    e.preventDefault();
    setView("explore");
  });

  dom.navTabs.forEach((tab) => {
    tab.addEventListener("click", async () => {
      const target = tab.dataset.nav;
      if (target === "builder") {
        if (state.activeVenue) {
          setView("builder");
        } else if (state.manifest.length > 0) {
          await openVenueInBuilder(state.manifest[0].id, state.mode);
        }
      } else {
        setView(target);
      }
    });
  });

  [dom.emptyRequestBtn, dom.footerRequestBtn].filter(Boolean).forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.exploreQuery.trim() && !dom.reqVenueName.value.trim()) {
        dom.reqVenueName.value = state.exploreQuery.trim();
      }
      setView("request");
      dom.reqVenueName.focus();
    });
  });

  dom.backToExplorerBtn.addEventListener("click", () => setView("explore"));
  dom.requestBackBtn.addEventListener("click", () => setView("explore"));

  dom.venueCardGrid.addEventListener("click", (event) => {
    const card = event.target.closest(".venue-card[data-venue-id]");
    if (!card) return;
    openVenueInBuilder(card.dataset.venueId, "play");
  });

  if (dom.loadMoreVenuesBtn) {
    dom.loadMoreVenuesBtn.addEventListener("click", () => {
      appendNextVenueBatch();
    });
  }

  dom.venueSearch.addEventListener("input", (e) => {
    state.exploreQuery = e.target.value;
    if (state.searchDebounceTimer) {
      window.clearTimeout(state.searchDebounceTimer);
      state.searchDebounceTimer = null;
    }
    const shouldDebounce =
      state.manifest.length > SEARCH_DEBOUNCE_THRESHOLD &&
      state.exploreQuery.trim().length > 0;
    if (shouldDebounce) {
      state.searchDebounceTimer = window.setTimeout(() => {
        state.searchDebounceTimer = null;
        renderExplorer();
      }, SEARCH_DEBOUNCE_MS);
    } else {
      renderExplorer();
    }
  });

  dom.venueSelect.addEventListener("change", () => {
    const id = dom.venueSelect.value;
    if (id) {
      openVenueInBuilder(id, state.mode);
    }
  });

  dom.modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === state.mode) return;
      state.mode = nextMode;
      syncModeControls();
      syncUrlState();
      regenerateWorkspace({ forceFresh: false });
    });
  });

  dom.switchToPrintBtn.addEventListener("click", () => {
    state.mode = "print";
    syncModeControls();
    syncUrlState();
    regenerateWorkspace({ forceFresh: false });
  });

  dom.gridButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.gridSize = Number(btn.dataset.grid) || DEFAULT_GRID_SIZE;
      syncGridControls();
      renderPoolInfo();
      regenerateWorkspace({ forceFresh: false });
    });
  });

  dom.presetButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const count = Number(btn.dataset.sheets);
      dom.sheetCount.value = String(count);
      state.sheetCount = count;
      syncModeControls();
      regenerateWorkspace({ forceFresh: true });
    });
  });

  dom.decSheetsBtn.addEventListener("click", () => {
    const current = Number.parseInt(dom.sheetCount.value, 10) || state.sheetCount;
    const next = Math.max(MIN_SHEET_COUNT, current - 1);
    dom.sheetCount.value = String(next);
    state.sheetCount = next;
    syncModeControls();
  });

  dom.incSheetsBtn.addEventListener("click", () => {
    const current = Number.parseInt(dom.sheetCount.value, 10) || state.sheetCount;
    const next = Math.min(MAX_SHEET_COUNT, current + 1);
    dom.sheetCount.value = String(next);
    state.sheetCount = next;
    syncModeControls();
  });

  dom.sheetCount.addEventListener("input", () => {
    const parsed = parseSheetCount(dom.sheetCount.value, MIN_SHEET_COUNT, MAX_SHEET_COUNT);
    if (parsed.ok) {
      state.sheetCount = parsed.value;
      syncModeControls();
    }
  });

  dom.showImagesToggle.addEventListener("change", () => {
    state.showImages = dom.showImagesToggle.checked;
    renderGeneratedSheets();
  });

  dom.showAreasToggle.addEventListener("change", () => {
    state.showAreas = dom.showAreasToggle.checked;
    renderGeneratedSheets();
  });

  dom.nameLineToggle.addEventListener("change", () => {
    state.includeNameLine = dom.nameLineToggle.checked;
    renderGeneratedSheets();
  });

  dom.inkSaverToggle.addEventListener("change", () => {
    state.inkSaverPrint = dom.inkSaverToggle.checked;
    document.body.classList.toggle("print-ink-saver", state.inkSaverPrint);
  });

  dom.clearCategoriesBtn.addEventListener("click", () => {
    state.selectedCategories.clear();
    dom.categoryList.querySelectorAll("input[type='checkbox']").forEach((cb) => {
      cb.checked = false;
    });
    dom.clearCategoriesBtn.hidden = true;
    clearFormError();
    renderPoolInfo();
    regenerateWorkspace({ forceFresh: true });
  });

  dom.builderForm.addEventListener("submit", (e) => {
    e.preventDefault();
    regenerateWorkspace({ forceFresh: true });
  });

  dom.clearStampsBtn.addEventListener("click", () => {
    if (!state.activeVenue || state.generatedCards.length === 0) return;
    const { hasFreeSpace, freeIndex } = getGridGeometry(state.gridSize);
    state.activeMarked = new Set(hasFreeSpace ? [freeIndex] : []);
    renderGeneratedSheets();
  });

  dom.prevSheetBtn.addEventListener("click", () => {
    state.activePacketIndex = Math.max(0, state.activePacketIndex - 1);
    updatePacketVisibility();
  });

  dom.nextSheetBtn.addEventListener("click", () => {
    state.activePacketIndex = Math.min(state.generatedCards.length - 1, state.activePacketIndex + 1);
    updatePacketVisibility();
  });

  dom.toggleAllSheetsBtn.addEventListener("click", () => {
    state.showAllPacketSheets = !state.showAllPacketSheets;
    updatePacketVisibility();
  });

  dom.printAllButton.addEventListener("click", triggerPrint);
  dom.stagePrintBtn.addEventListener("click", triggerPrint);
  window.addEventListener("beforeprint", () => {
    dom.bingoContainer.querySelectorAll("img").forEach((img) => {
      img.loading = "eager";
    });
  });

  dom.requestVenueForm.addEventListener("submit", handleRequestSubmit);
  dom.copyRequestBtn.addEventListener("click", async () => {
    if (!state.lastRequestMarkdown) return;
    try {
      await navigator.clipboard.writeText(state.lastRequestMarkdown);
      dom.copyConfirm.textContent = "Copied Markdown!";
    } catch {
      dom.copyConfirm.textContent = "Select and copy the preview box above.";
    }
  });
}

async function init() {
  document.body.classList.toggle("print-ink-saver", state.inkSaverPrint);
  wireEvents();
  await loadSiteConfig();
  applyUiTheme(resolveInitialTheme(state.siteConfig.defaultTheme), { persist: false });

  try {
    const response = await fetch(MANIFEST_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} loading ${MANIFEST_URL}`);
    }
    const manifestData = await response.json();
    if (!Array.isArray(manifestData.venues) || manifestData.venues.length === 0) {
      throw new Error("Venue catalog is empty.");
    }

    state.manifest = manifestData.venues;
    state.manifestById = new Map(state.manifest.map((v) => [v.id, v]));
    state.searchIndex = createVenueSearchIndex(state.manifest);
    state.venueSelectPopulated = false;
    renderExplorer();

    const params = new URLSearchParams(window.location.search);
    const requestedVenue = params.get("venue");
    const requestedView = params.get("view");
    const requestedMode = params.get("mode") === "print" ? "print" : "play";

    if (requestedView === "request") {
      setView("request", { syncUrl: false });
    } else if (requestedVenue && state.manifestById.has(requestedVenue)) {
      await openVenueInBuilder(requestedVenue, requestedMode);
    } else {
      setView("explore", { syncUrl: false });
    }
  } catch (err) {
    dom.explorerSummary.textContent =
      "Could not fetch venue catalog. Serve this folder over HTTP (e.g. python3 -m http.server 8000).";
    showGlobalError(err.message);
  }
}

init();
