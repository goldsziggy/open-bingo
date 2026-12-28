#!/usr/bin/env node
/**
 * Respectful, zero-dependency public webpage extractor for building Open Bingo venue JSONs.
 * - Checks robots.txt before fetching (exit code 2 if disallowed).
 * - Detects anti-bot challenges like Cloudflare without bypassing (exit code 3 with --from-file instructions).
 * - Extracts headings, list items, structured exhibit/animal cards with thumbnail images, and same-origin links.
 *
 * Usage:
 *   node scripts/fetch-page-text.mjs https://racinezoo.org/pages/animals
 *   node scripts/fetch-page-text.mjs --from-file saved-page.html --base-url https://museums.kenosha.org/
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const USER_AGENT = "OpenBingoBot/1.0 (+https://github.com/goldsziggy/open-bingo)";
const FETCH_TIMEOUT_MS = 15000;

const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&ndash;": "-",
  "&mdash;": "—",
  "&rsquo;": "'",
  "&lsquo;": "'",
  "&rdquo;": '"',
  "&ldquo;": '"',
};

const TRACKER_OR_ICON_RE =
  /(doubleclick|googlesyndication|facebook\.com\/tr|pixel|1x1|star\.gif|logo|icon-filter|new_arrival|newborn|\.svg(?:\?|$))/i;

export function decodeHtmlEntities(text) {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => HTML_ENTITIES[entity] ?? entity);
}

function cleanText(raw) {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function getAttr(tag, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tag.match(re);
  if (!m) return "";
  return decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? "").trim();
}

function resolveUrl(rawUrl, baseUrl) {
  if (!rawUrl) return "";
  const cleaned = rawUrl.trim();
  if (cleaned.startsWith("data:") || cleaned.startsWith("javascript:")) return "";
  try {
    const parsed = baseUrl ? new URL(cleaned, baseUrl) : new URL(cleaned);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

/**
 * Pick a crisp, lightweight thumbnail (~300-540px wide) from srcset when available, else src.
 */
export function pickThumbnailFromImgTag(imgTag, baseUrl = "") {
  const widthAttr = Number.parseInt(getAttr(imgTag, "width"), 10);
  const heightAttr = Number.parseInt(getAttr(imgTag, "height"), 10);
  if ((widthAttr && widthAttr <= 4) || (heightAttr && heightAttr <= 4)) {
    return "";
  }

  const srcset = getAttr(imgTag, "srcset") || getAttr(imgTag, "data-srcset");
  if (srcset) {
    const candidates = [];
    for (const part of srcset.split(",")) {
      const tokens = part.trim().split(/\s+/);
      if (tokens.length === 0 || !tokens[0]) continue;
      const url = resolveUrl(tokens[0], baseUrl);
      if (!url || TRACKER_OR_ICON_RE.test(url)) continue;
      const descriptor = tokens[1] || "";
      const widthMatch = descriptor.match(/^(\d+)w$/i);
      candidates.push({ url, width: widthMatch ? Number.parseInt(widthMatch[1], 10) : 9999 });
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.width - b.width);
      const ideal = candidates.find((c) => c.width >= 260 && c.width <= 600);
      return (ideal || candidates[0]).url;
    }
  }

  const rawSrc = getAttr(imgTag, "src") || getAttr(imgTag, "data-src") || getAttr(imgTag, "data-lazy-src");
  const resolved = resolveUrl(rawSrc, baseUrl);
  if (!resolved || TRACKER_OR_ICON_RE.test(resolved)) return "";
  return resolved;
}

/**
 * Detect Cloudflare / anti-bot challenge responses so the tool exits cleanly without bypassing.
 */
export function detectAntiBotChallenge(status, headers, bodySnippet = "") {
  const getHeader = (name) =>
    headers && typeof headers.get === "function" ? (headers.get(name) || "").toLowerCase() : "";

  const cfMitigated = getHeader("cf-mitigated");
  if (cfMitigated.includes("challenge")) {
    return "Cloudflare anti-bot challenge (cf-mitigated: challenge)";
  }
  if (
    (status === 403 || status === 503) &&
    /challenges\.cloudflare\.com|just a moment\.\.\.|attention required!\s*\|\s*cloudflare/i.test(
      bodySnippet,
    )
  ) {
    return "Cloudflare anti-bot interstitial";
  }
  if ((status === 403 || status === 503) && getHeader("server").includes("cloudflare") && getHeader("cf-ray")) {
    return "Cloudflare WAF / bot protection";
  }
  return null;
}

/**
 * Parse robots.txt for wildcard (*) user-agent Disallow/Allow rules and check if path is permitted.
 */
export function isPathAllowedByRobots(robotsTxt, targetPath) {
  if (!robotsTxt || typeof robotsTxt !== "string") return true;
  const lines = robotsTxt.split(/\r?\n/);
  let inWildcardSection = false;
  const rules = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;

    const directive = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (directive === "user-agent") {
      inWildcardSection = value === "*";
    } else if (inWildcardSection && (directive === "disallow" || directive === "allow")) {
      if (value) {
        rules.push({ type: directive, prefix: value });
      }
    }
  }

  let matched = null;
  for (const rule of rules) {
    if (targetPath.startsWith(rule.prefix)) {
      if (
        !matched ||
        rule.prefix.length > matched.prefix.length ||
        (rule.prefix.length === matched.prefix.length && rule.type === "allow")
      ) {
        matched = rule;
      }
    }
  }

  return matched ? matched.type === "allow" : true;
}

/**
 * Extract structured page metadata, headings, list candidates, image-paired cards, and same-origin links.
 */
export function extractPageSummary(html, baseUrl = "") {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? cleanText(titleMatch[1]) : "";

  const descMatch = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["'][^>]*>/i,
  );
  const description = descMatch ? cleanText(descMatch[1]) : "";

  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const contentHtml = (mainMatch ? mainMatch[1] : html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const headings = [];
  const seenHeadings = new Set();
  for (const match of contentHtml.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)) {
    const text = cleanText(match[2]);
    if (text.length >= 2 && text.length <= 120 && !seenHeadings.has(text.toLowerCase())) {
      seenHeadings.add(text.toLowerCase());
      headings.push({ level: Number(match[1]), text });
    }
  }

  const listItems = [];
  const seenItems = new Set();
  for (const match of contentHtml.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const text = cleanText(match[1]);
    if (text.length >= 2 && text.length <= 100 && !seenItems.has(text.toLowerCase())) {
      seenItems.add(text.toLowerCase());
      listItems.push(text);
    }
  }

  const formatSlugLabel = (slug) =>
    slug
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

  // Extract cards with thumbnails: first from <article> blocks, then from <a><img ...></a> pairs.
  const cards = [];
  const seenCards = new Set();
  const addCard = ({ name, image = "", category = "", area = "", url = "" }) => {
    const cleanName = cleanText(name);
    if (cleanName.length < 2 || cleanName.length > 100) return;
    const key = cleanName.toLowerCase();
    if (seenCards.has(key)) {
      const existing = cards.find((c) => c.name.toLowerCase() === key);
      if (existing && !existing.image && image) existing.image = image;
      if (existing && !existing.category && category) existing.category = category;
      if (existing && !existing.area && area) existing.area = area;
      if (existing && !existing.url && url) existing.url = url;
      return;
    }
    seenCards.add(key);
    cards.push({
      name: cleanName,
      ...(image ? { image } : {}),
      ...(category ? { category } : {}),
      ...(area ? { area } : {}),
      ...(url ? { url } : {}),
    });
  };

  for (const articleMatch of contentHtml.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/gi)) {
    const openAttrs = articleMatch[1] || "";
    const body = articleMatch[2] || "";
    const headingMatch = body.match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const linkMatch = body.match(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>/i);

    let thumb = "";
    let fallbackAlt = "";
    for (const imgMatch of body.matchAll(/<img\b[^>]*>/gi)) {
      const candidate = pickThumbnailFromImgTag(imgMatch[0], baseUrl);
      if (candidate) {
        thumb = candidate;
        fallbackAlt = getAttr(imgMatch[0], "alt");
        break;
      }
    }

    const openTag = `<x ${openAttrs}>`;
    const classList = getAttr(openTag, "class");
    const classCategoryMatch = classList.match(/\bclassification-([a-z0-9-]+)\b/i);
    const classExhibitMatch = classList.match(/\bexhibit-([a-z0-9-]+)\b/i);

    const categoryAttr =
      getAttr(openTag, "data-animal-category") ||
      getAttr(openTag, "data-category") ||
      (classCategoryMatch ? formatSlugLabel(classCategoryMatch[1]) : "");
    const areaAttr =
      getAttr(openTag, "data-area") ||
      (classExhibitMatch ? formatSlugLabel(classExhibitMatch[1]) : "");

    const name = headingMatch ? headingMatch[1] : fallbackAlt;
    if (name) {
      addCard({
        name,
        image: thumb,
        category: categoryAttr,
        area: areaAttr,
        url: linkMatch ? resolveUrl(linkMatch[1], baseUrl) : "",
      });
    }
  }

  // Pair linked featured images with their destination URLs (common in WordPress / Elementor directories)
  const imageByHref = new Map();
  for (const aImgMatch of contentHtml.matchAll(
    /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>\s*(<img\b[^>]*>)\s*<\/a>/gi,
  )) {
    const url = resolveUrl(aImgMatch[1], baseUrl);
    const thumb = pickThumbnailFromImgTag(aImgMatch[2], baseUrl);
    if (url && thumb && !imageByHref.has(url)) {
      imageByHref.set(url, thumb);
    }
  }

  const links = [];
  const seenUrls = new Set();
  let origin = "";
  try {
    if (baseUrl) origin = new URL(baseUrl).origin;
  } catch {
    origin = "";
  }

  for (const match of contentHtml.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const rawHref = match[1].trim();
    const label = cleanText(match[2]);
    if (!label || label.length > 100) continue;

    let resolvedUrl = rawHref;
    if (baseUrl) {
      resolvedUrl = resolveUrl(rawHref, baseUrl);
      if (!resolvedUrl) continue;
      if (origin && new URL(resolvedUrl).origin !== origin) continue;
    }

    if (imageByHref.has(resolvedUrl)) {
      addCard({ name: label, image: imageByHref.get(resolvedUrl), url: resolvedUrl });
    }

    if (!seenUrls.has(resolvedUrl)) {
      seenUrls.add(resolvedUrl);
      links.push({ text: label, url: resolvedUrl });
    }
  }

  return {
    baseUrl,
    title,
    description,
    headings: headings.slice(0, 150),
    listItems: listItems.slice(0, 250),
    cards: cards.slice(0, 250),
    sameOriginLinks: links.slice(0, 200),
  };
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,text/plain" },
      redirect: "follow",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runCli() {
  const args = process.argv.slice(2);
  const fromFileIdx = args.indexOf("--from-file");
  const baseUrlIdx = args.indexOf("--base-url");

  if (fromFileIdx !== -1) {
    const filePath = args[fromFileIdx + 1];
    if (!filePath) {
      console.error("Usage: node scripts/fetch-page-text.mjs --from-file <html-file> [--base-url <url>]");
      process.exit(1);
    }
    const html = fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
    const baseUrl = baseUrlIdx !== -1 ? args[baseUrlIdx + 1] || "" : "";
    console.log(JSON.stringify(extractPageSummary(html, baseUrl), null, 2));
    return;
  }

  const targetUrl = args.find((arg) => !arg.startsWith("--"));
  if (!targetUrl) {
    console.error("Usage: node scripts/fetch-page-text.mjs <https://venue-url>");
    process.exit(1);
  }

  let parsed;
  try {
    parsed = new URL(targetUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Only http(s) URLs are supported.");
    }
  } catch (err) {
    console.error(`Invalid URL "${targetUrl}": ${err.message}`);
    process.exit(1);
  }

  // Respect robots.txt before fetching the page.
  const robotsUrl = `${parsed.origin}/robots.txt`;
  try {
    const robotsRes = await fetchWithTimeout(robotsUrl);
    if (robotsRes.ok) {
      const robotsTxt = await robotsRes.text();
      if (!isPathAllowedByRobots(robotsTxt, parsed.pathname)) {
        console.error(`BLOCKED by robots.txt (${robotsUrl}) for path "${parsed.pathname}".`);
        process.exit(2);
      }
    }
  } catch {
    // If robots.txt is unreachable, proceed cautiously on public page fetch.
  }

  const res = await fetchWithTimeout(parsed.toString());
  const html = await res.text();
  const challenge = detectAntiBotChallenge(res.status, res.headers, html.slice(0, 2000));
  if (challenge) {
    console.error(
      `BLOCKED by anti-bot protection (${challenge}) on ${parsed.toString()}. Do not bypass; save the public page HTML in a browser and re-run with: node scripts/fetch-page-text.mjs --from-file <saved.html> --base-url "${parsed.toString()}"`,
    );
    process.exit(3);
  }

  if (!res.ok) {
    console.error(`HTTP ${res.status} fetching ${parsed.toString()}`);
    process.exit(1);
  }

  const summary = extractPageSummary(html, res.url || parsed.toString());
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  });
}
