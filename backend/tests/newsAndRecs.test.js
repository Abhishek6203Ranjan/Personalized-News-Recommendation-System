const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isPrivateOrReservedIp,
  isSafePublicUrlSyntax,
  parseRssItems,
  extractFromHtml,
} = require("../services/newsService");
const {
  extractKeywords,
  inferCategoryFromText,
  interleave70_30,
} = require("../services/recommendationService");

test("SSRF URL & IP validators block private, loopback, metadata, and encoded hosts", () => {
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.12.34.56"), true);
  assert.equal(isPrivateOrReservedIp("172.16.0.5"), true);
  assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  assert.equal(isSafePublicUrlSyntax("http://localhost:5000/api"), false);
  assert.equal(isSafePublicUrlSyntax("http://[::1]/secret"), false);
  assert.equal(isSafePublicUrlSyntax("http://2130706433/"), false);
  assert.equal(isSafePublicUrlSyntax("file:///etc/passwd"), false);
  assert.equal(isSafePublicUrlSyntax("https://user:pass@example.com"), false);
  assert.equal(isSafePublicUrlSyntax("https://www.bbc.com/news/world-123"), true);
});

test("parseRssItems supports both RSS <item> and Atom <entry> feeds", () => {
  const rss = `
    <rss><channel>
      <item>
        <title>AI Breakthrough in Robotics</title>
        <link>https://example.com/rss-1</link>
        <description>Researchers built a new model.</description>
        <pubDate>Mon, 01 Dec 2025 10:00:00 GMT</pubDate>
      </item>
    </channel></rss>`;
  const rssItems = parseRssItems(rss, { name: "Example" });
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].url, "https://example.com/rss-1");

  const atom = `
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry>
        <title>ISRO Launches Weather Satellite</title>
        <link rel="alternate" href="https://example.com/atom-1" />
        <summary>Successful orbital deployment reported.</summary>
        <updated>2025-12-01T12:00:00Z</updated>
      </entry>
    </feed>`;
  const atomItems = parseRssItems(atom, { name: "Science Feed" });
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].url, "https://example.com/atom-1");
  assert.equal(atomItems[0].description, "Successful orbital deployment reported.");
});

test("extractFromHtml strips scripts/nav/footer and handles nested article tags", () => {
  const html = `
    <html>
      <body>
        <nav><p>Navigation links that are long enough to accidentally trigger extraction if not stripped.</p></nav>
        <article>
          <script>var p = "<p>Injected script paragraph text that must never appear in body.</p>";</script>
          <article class="nested">
            <p>First real paragraph describing major advances in semiconductor manufacturing across India.</p>
          </article>
          <p>Second real paragraph covering supply chain investments and domestic chip fabrication plans.</p>
        </article>
      </body>
    </html>`;
  const extracted = extractFromHtml(html);
  assert.equal(extracted.pTags.length, 2);
  assert.ok(extracted.bodyText.includes("semiconductor manufacturing"));
  assert.ok(extracted.bodyText.includes("domestic chip fabrication"));
  assert.ok(!extracted.bodyText.includes("Navigation links"));
  assert.ok(!extracted.bodyText.includes("Injected script"));
});

test("recommendation helpers extract keywords, infer categories, and interleave 70/30", () => {
  const kws = extractKeywords("OpenAI releases new AI model for robotics and developers");
  assert.ok(kws.includes("openai"));
  assert.ok(kws.includes("ai"));
  assert.ok(!kws.includes("new"));

  assert.equal(inferCategoryFromText("ISRO launches lunar satellite mission"), "science");
  assert.equal(inferCategoryFromText("Sensex and Nifty rally after RBI repo rate"), "business");

  const interest = Array.from({ length: 14 }, (_, idx) => ({ id: `i-${idx}` }));
  const explore = Array.from({ length: 6 }, (_, idx) => ({ id: `e-${idx}` }));
  const mixed = interleave70_30(interest, explore, 20);
  assert.equal(mixed.length, 20);
  assert.equal(mixed.filter((x) => x.id.startsWith("i-")).length, 14);
  assert.equal(mixed.filter((x) => x.id.startsWith("e-")).length, 6);
});
