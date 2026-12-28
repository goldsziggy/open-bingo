import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeHtmlEntities,
  detectAntiBotChallenge,
  extractPageSummary,
  isPathAllowedByRobots,
  pickThumbnailFromImgTag,
} from "./fetch-page-text.mjs";

test("isPathAllowedByRobots respects Disallow and longest-prefix Allow rules", () => {
  const robots = `
User-agent: *
Disallow: /private/
Disallow: /animals/admin
Allow: /animals/
`;
  assert.equal(isPathAllowedByRobots(robots, "/animals/mammals"), true);
  assert.equal(isPathAllowedByRobots(robots, "/animals/admin/edit"), false);
  assert.equal(isPathAllowedByRobots(robots, "/private/staff"), false);
  assert.equal(isPathAllowedByRobots(robots, "/exhibits"), true);
});

test("pickThumbnailFromImgTag selects ideal srcset width, resolves // URLs, and skips pixels/SVGs", () => {
  const shopifyImg = `<img src="//racinezoo.org/cdn/shop/files/lion.jpg?width=1200" srcset="//racinezoo.org/cdn/shop/files/lion.jpg?width=360 360w, //racinezoo.org/cdn/shop/files/lion.jpg?width=1200 1200w" width="1200" height="800">`;
  assert.equal(
    pickThumbnailFromImgTag(shopifyImg, "https://racinezoo.org/pages/animals"),
    "https://racinezoo.org/cdn/shop/files/lion.jpg?width=360",
  );

  const trackerImg = `<img src="https://ad.doubleclick.net/pixel.gif" width="1" height="1">`;
  assert.equal(pickThumbnailFromImgTag(trackerImg, "https://milwaukeezoo.org/"), "");

  const badgeSvg = `<img src="/wp-content/uploads/new_arrival.svg">`;
  assert.equal(pickThumbnailFromImgTag(badgeSvg, "https://milwaukeezoo.org/"), "");
});

test("detectAntiBotChallenge detects Cloudflare cf-mitigated header and interstitial body", () => {
  const cfHeaders = new Headers({ "cf-mitigated": "challenge" });
  assert.ok(detectAntiBotChallenge(403, cfHeaders, ""));
  assert.ok(
    detectAntiBotChallenge(403, new Headers(), "<title>Just a moment...</title>challenges.cloudflare.com"),
  );
  assert.equal(detectAntiBotChallenge(200, new Headers(), "<html><body>OK</body></html>"), null);
});

test("extractPageSummary parses Shopify & WordPress/Elementor cards with h5 titles, areas, and skips badge SVGs", () => {
  const html = `
<!doctype html>
<html>
  <head>
    <title>Zoo &amp; Museum Directory</title>
    <meta name="description" content="Explore animals &amp; exhibits." />
  </head>
  <body>
    <nav><a href="/tickets">Buy Tickets</a></nav>
    <main>
      <article class="conservation-card" data-animal-category="mammals">
        <a href="//racinezoo.org/cdn/shop/files/lion.pdf">
          <img src="//racinezoo.org/cdn/shop/files/lion.jpg?width=1200" srcset="//racinezoo.org/cdn/shop/files/lion.jpg?width=360 360w" alt="African Lion">
          <h3>African Lion</h3>
        </a>
      </article>
      <article class="elementor-post classification-mammal exhibit-primates-of-the-world">
        <img src="/wp-content/uploads/new_arrival.svg">
        <a href="https://milwaukeezoo.org/visit/meet-our-animals/white-fronted-marmoset/">
          <img alt="White-fronted marmoset sitting in a tree" src="https://milwaukeezoo.org/wp-content/uploads/marmoset-768x512.jpg" srcset="https://milwaukeezoo.org/wp-content/uploads/marmoset-300x200.jpg 300w, https://milwaukeezoo.org/wp-content/uploads/marmoset-768x512.jpg 768w">
        </a>
        <h5><a href="https://milwaukeezoo.org/visit/meet-our-animals/white-fronted-marmoset/">White-Fronted Marmoset</a></h5>
      </article>
      <section>
        <h2>Kenosha Public Museum</h2>
        <ul>
          <li>Schaefer Mammoth Replica</li>
          <li>Hebior Mammoth Replica</li>
        </ul>
      </section>
    </main>
  </body>
</html>`;

  const summary = extractPageSummary(html, "https://milwaukeezoo.org/visit/meet-our-animals/");
  assert.equal(summary.title, "Zoo & Museum Directory");
  assert.equal(summary.cards.length, 2);

  assert.equal(summary.cards[0].name, "African Lion");
  assert.equal(summary.cards[0].category, "mammals");
  assert.equal(summary.cards[0].image, "https://racinezoo.org/cdn/shop/files/lion.jpg?width=360");

  assert.equal(summary.cards[1].name, "White-Fronted Marmoset");
  assert.equal(summary.cards[1].category, "Mammal");
  assert.equal(summary.cards[1].area, "Primates Of The World");
  assert.equal(
    summary.cards[1].image,
    "https://milwaukeezoo.org/wp-content/uploads/marmoset-300x200.jpg",
  );
  assert.deepEqual(summary.listItems, ["Schaefer Mammoth Replica", "Hebior Mammoth Replica"]);
});

test("decodeHtmlEntities decodes named and numeric entities", () => {
  assert.equal(
    decodeHtmlEntities("Blanding&#39;s Turtle &amp; &#x27;Friends&#x27;"),
    "Blanding's Turtle & 'Friends'",
  );
});
