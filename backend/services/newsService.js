const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 7000;
const MAX_ARTICLES = 20;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const CATEGORY_FEEDS = {
  latest: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms" },
    { name: "NDTV", url: "https://feeds.feedburner.com/ndtvnews-top-stories" },
    { name: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss" },
    { name: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  ],
  india: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms" },
    { name: "NDTV", url: "https://feeds.feedburner.com/ndtvnews-india-news" },
    { name: "The Hindu", url: "https://www.thehindu.com/news/national/feeder/default.rss" },
    { name: "Indian Express", url: "https://indianexpress.com/section/india/feed/" },
  ],
  world: [
    { name: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/296589292.cms" },
    { name: "NDTV", url: "https://feeds.feedburner.com/ndtvnews-world-news" },
  ],
  politics: [
    { name: "Indian Express", url: "https://indianexpress.com/section/political-pulse/feed/" },
    { name: "Livemint", url: "https://www.livemint.com/rss/politics" },
    { name: "BBC News", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
  ],
  technology: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/66949542.cms" },
    { name: "Gadgets 360", url: "https://feeds.feedburner.com/gadgets360-latest" },
    { name: "Livemint", url: "https://www.livemint.com/rss/technology" },
    { name: "BBC News", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  ],
  ai: [
    { name: "Indian Express", url: "https://indianexpress.com/section/technology/artificial-intelligence/feed/" },
    { name: "MIT Technology Review", url: "https://www.technologyreview.com/topic/artificial-intelligence/feed" },
    {
      name: "Bing News",
      url: "https://www.bing.com/news/search?q=artificial+intelligence+AI&format=rss",
      type: "bing",
    },
  ],
  sports: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/4719148.cms" },
    { name: "NDTV Sports", url: "https://feeds.feedburner.com/ndtvsports-latest" },
    { name: "Indian Express", url: "https://indianexpress.com/section/sports/feed/" },
    { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
  ],
  business: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/1898055.cms" },
    { name: "NDTV Profit", url: "https://feeds.feedburner.com/ndtvprofit-latest" },
    { name: "Livemint", url: "https://www.livemint.com/rss/economy" },
    { name: "The Hindu", url: "https://www.thehindu.com/business/feeder/default.rss" },
  ],
  entertainment: [
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms" },
    { name: "NDTV Movies", url: "https://feeds.feedburner.com/ndtvmovies-latest" },
    { name: "Indian Express", url: "https://indianexpress.com/section/entertainment/feed/" },
  ],
  science: [
    {
      name: "Spaceflight News",
      url: "https://api.spaceflightnewsapi.net/v4/articles/?limit=15",
      type: "spaceflight",
    },
    { name: "BBC News", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
    { name: "The Hindu", url: "https://www.thehindu.com/sci-tech/science/feeder/default.rss" },
    { name: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeeds/-2128672765.cms" },
  ],
};

const cache = new Map();
const pendingFetches = new Map();

const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
};

function decodeEntities(text = "") {
  return String(text).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (full, code) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = parseInt(code.slice(2), 16);
      return Number.isNaN(cp) ? full : String.fromCodePoint(cp);
    }
    if (code.startsWith("#")) {
      const cp = parseInt(code.slice(1), 10);
      return Number.isNaN(cp) ? full : String.fromCodePoint(cp);
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? full;
  });
}

function unwrapCdata(text = "") {
  return String(text).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
}

function stripHtml(text = "") {
  const decoded = decodeEntities(unwrapCdata(text));
  return decoded
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTagValue(block, tagName) {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
  const match = block.match(regex);
  return match ? match[1].trim() : "";
}

function extractAttrUrl(block, tagPattern) {
  const regex = new RegExp(`<${tagPattern}\\b([^>]*)/?>`, "gi");
  let match;
  while ((match = regex.exec(block)) !== null) {
    const attrs = match[1];
    const typeMatch = attrs.match(/\btype=["']([^"']+)["']/i);
    const mediumMatch = attrs.match(/\bmedium=["']([^"']+)["']/i);
    if (mediumMatch && mediumMatch[1].toLowerCase() !== "image") continue;
    if (typeMatch && !typeMatch[1].toLowerCase().startsWith("image/") && typeMatch[1] !== "image") {
      // Allow media:content without strict image mime if URL looks like an image
      const urlCheck = attrs.match(/\burl=["']([^"']+)["']/i);
      if (!urlCheck || !/\.(jpe?g|png|webp|gif|cms)/i.test(urlCheck[1])) {
        continue;
      }
    }
    const urlMatch = attrs.match(/\b(?:url|href)=["']([^"']+)["']/i);
    if (urlMatch && urlMatch[1]) {
      return decodeEntities(urlMatch[1].trim());
    }
  }
  return "";
}

function extractImageFromHtml(html = "") {
  const decoded = decodeEntities(unwrapCdata(html));
  const match = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match ? match[1].trim() : "";
}

function normalizeImageUrl(url) {
  if (!url) return "";
  let cleaned = url.trim();
  if (cleaned.startsWith("//")) cleaned = `https:${cleaned}`;
  if (cleaned.startsWith("http://www.bing.com/")) {
    cleaned = cleaned.replace("http://", "https://");
  }
  return cleaned;
}

function normalizeLink(rawLink, feedType) {
  const cleaned = decodeEntities(unwrapCdata(rawLink)).trim();
  if (!cleaned) return "";
  if (feedType === "bing") {
    try {
      const parsed = new URL(cleaned);
      const targetUrl = parsed.searchParams.get("url");
      if (targetUrl) return targetUrl;
    } catch {
      return cleaned;
    }
  }
  return cleaned;
}

function toIsoDate(rawDate) {
  if (!rawDate) return new Date().toISOString();
  const cleaned = unwrapCdata(rawDate).trim();
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function truncateText(text, maxLength = 260) {
  if (!text || text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

function parseRssItems(xml, feedConfig) {
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];

  for (const block of itemMatches) {
    const rawTitle = extractTagValue(block, "title");
    let title = stripHtml(rawTitle);
    if (!title) continue;

    const rawLink = extractTagValue(block, "link");
    const url = normalizeLink(rawLink, feedConfig.type);
    if (!url) continue;

    const explicitSource =
      stripHtml(extractTagValue(block, "News:Source")) ||
      stripHtml(extractTagValue(block, "source"));
    const sourceName = explicitSource || feedConfig.name;

    if (feedConfig.type === "google" && sourceName) {
      const suffix = ` - ${sourceName}`;
      if (title.endsWith(suffix)) {
        title = title.slice(0, -suffix.length).trim();
      }
    }

    const rawDesc = extractTagValue(block, "description");
    const mediaDesc = extractTagValue(block, "media:description");
    const contentEncoded = extractTagValue(block, "content:encoded");

    let description = stripHtml(rawDesc);
    if (!description || (feedConfig.type === "google" && description.includes(title))) {
      description = stripHtml(mediaDesc) || stripHtml(contentEncoded);
    }
    if (!description) {
      description = `Read the latest coverage from ${sourceName}.`;
    }
    description = truncateText(description);

    const rawImage =
      extractAttrUrl(block, "media:content") ||
      extractAttrUrl(block, "media:thumbnail") ||
      extractAttrUrl(block, "enclosure") ||
      stripHtml(extractTagValue(block, "News:Image")) ||
      extractImageFromHtml(rawDesc) ||
      extractImageFromHtml(contentEncoded);

    const rawDate =
      extractTagValue(block, "pubDate") ||
      extractTagValue(block, "dc:date") ||
      extractTagValue(block, "published") ||
      extractTagValue(block, "updated");

    items.push({
      title,
      description,
      urlToImage: normalizeImageUrl(rawImage),
      source: { name: sourceName },
      publishedAt: toIsoDate(rawDate),
      url,
    });
  }

  return items;
}

async function fetchFeed(feedConfig) {
  const response = await fetch(feedConfig.url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, application/json, text/xml" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Feed ${feedConfig.name} failed with status ${response.status}`);
  }

  if (feedConfig.type === "spaceflight") {
    const data = await response.json();
    const results = Array.isArray(data.results) ? data.results : [];
    return results.map((item) => ({
      title: item.title || "Untitled",
      description: truncateText((item.summary || "").trim()) || "Space and science news update.",
      urlToImage: normalizeImageUrl(item.image_url || ""),
      source: { name: item.news_site || "Spaceflight News" },
      publishedAt: toIsoDate(item.published_at),
      url: item.url,
    }));
  }

  const xml = await response.text();
  return parseRssItems(xml, feedConfig);
}

function deduplicateAndRank(articles, maxCount = MAX_ARTICLES, maxPerSource = 7, imageBonusMs = 6 * 3600 * 1000) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const sourceCounts = new Map();

  const sorted = [...articles].sort((a, b) => {
    const scoreA = new Date(a.publishedAt).getTime() + (a.urlToImage ? imageBonusMs : 0);
    const scoreB = new Date(b.publishedAt).getTime() + (b.urlToImage ? imageBonusMs : 0);
    return scoreB - scoreA;
  });

  const result = [];
  for (const article of sorted) {
    const normTitle = article.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 55);
    if (seenUrls.has(article.url) || (normTitle && seenTitles.has(normTitle))) {
      continue;
    }

    const src = article.source?.name || "Unknown";
    const count = sourceCounts.get(src) || 0;
    if (count >= maxPerSource) continue;

    seenUrls.add(article.url);
    if (normTitle) seenTitles.add(normTitle);
    sourceCounts.set(src, count + 1);
    result.push(article);

    if (result.length >= maxCount) break;
  }

  // If source diversity cap left fewer than maxCount, backfill without cap
  if (result.length < maxCount) {
    for (const article of sorted) {
      const normTitle = article.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 55);
      if (seenUrls.has(article.url) || (normTitle && seenTitles.has(normTitle))) continue;
      seenUrls.add(article.url);
      if (normTitle) seenTitles.add(normTitle);
      result.push(article);
      if (result.length >= maxCount) break;
    }
  }

  return result;
}

async function getWithCache(cacheKey, ttlMs, loader) {
  const cached = cache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data;
  }

  if (pendingFetches.has(cacheKey)) {
    return pendingFetches.get(cacheKey);
  }

  const promise = (async () => {
    try {
      const data = await loader();
      const shouldCache = Array.isArray(data)
        ? data.length > 0
        : Boolean(data && typeof data === "object");
      if (shouldCache) {
        cache.set(cacheKey, { data, expiresAt: Date.now() + ttlMs });
      }
      return data;
    } finally {
      pendingFetches.delete(cacheKey);
    }
  })();

  pendingFetches.set(cacheKey, promise);
  return promise;
}

function isValidCategory(category) {
  return Object.prototype.hasOwnProperty.call(CATEGORY_FEEDS, category);
}

async function fetchCategoryNews(categoryKey) {
  const feeds = CATEGORY_FEEDS[categoryKey];
  if (!feeds) {
    throw new Error(`Invalid category: ${categoryKey}`);
  }

  return getWithCache(`cat:${categoryKey}`, CACHE_TTL_MS, async () => {
    const settled = await Promise.allSettled(feeds.map((feed) => fetchFeed(feed)));
    const allArticles = [];

    settled.forEach((outcome, index) => {
      if (outcome.status === "fulfilled") {
        allArticles.push(...outcome.value);
      } else {
        console.warn(`Feed failed (${feeds[index].name}):`, outcome.reason?.message);
      }
    });

    return deduplicateAndRank(allArticles, MAX_ARTICLES, 7);
  });
}

function searchCachedArticles(query) {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return [];

  const termRegexes = terms.map((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i");
  });

  const matches = [];
  for (const [key, entry] of cache.entries()) {
    if (!key.startsWith("cat:") || !Array.isArray(entry.data)) continue;
    for (const article of entry.data) {
      const haystack = `${article.title} ${article.description}`;
      if (termRegexes.every((rx) => rx.test(haystack))) {
        matches.push(article);
      }
    }
  }
  return matches;
}

async function searchNews(query) {
  const normalized = query.trim().toLowerCase();

  return getWithCache(`search:${normalized}`, SEARCH_CACHE_TTL_MS, async () => {
    const bingFeed = {
      name: "Bing News",
      url: `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`,
      type: "bing",
    };
    const googleFeed = {
      name: "Google News",
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`,
      type: "google",
    };

    const cachedMatches = searchCachedArticles(query);

    const [bingRes, googleRes] = await Promise.allSettled([
      fetchFeed(bingFeed),
      fetchFeed(googleFeed),
    ]);

    const combined = [...cachedMatches];
    if (bingRes.status === "fulfilled") combined.push(...bingRes.value);
    if (googleRes.status === "fulfilled") combined.push(...googleRes.value);

    // Prioritize search results that include images & summaries (up to 72h bonus)
    return deduplicateAndRank(combined, MAX_ARTICLES, 6, 72 * 3600 * 1000);
  });
}

const ARTICLE_CACHE_TTL_MS = 30 * 60 * 1000;
const BOILERPLATE_RX =
  /cookie|subscribe|subscription|sign in|log in|copyright|all rights reserved|advertisement|newsletter|follow us|download app|terms of service|privacy policy|read also|view from india/i;

function isSafePublicUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanArticleText(raw = "") {
  const once = decodeEntities(String(raw));
  const twice = decodeEntities(once);
  return twice.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function splitIntoSentences(text = "") {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘'])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 35 && !BOILERPLATE_RX.test(s));
}

function buildFallbackDetails(title, description, source) {
  const cleanDesc = cleanArticleText(description || "");
  const sentences = splitIntoSentences(cleanDesc);
  const highlights =
    sentences.length >= 2
      ? sentences.slice(0, 4)
      : [
          title ? `Headline: ${cleanArticleText(title)}` : null,
          cleanDesc && !cleanDesc.startsWith("Read the latest coverage")
            ? cleanDesc
            : null,
          source ? `Published by ${source}. Open the original article for full reporting.` : null,
        ].filter(Boolean);

  return {
    highlights,
    paragraphs: cleanDesc ? [cleanDesc] : [],
    image: "",
    readingTime: "1 min read",
  };
}

function extractMetaContent(html, attrName, attrValue) {
  const rx = new RegExp(
    `<meta[^>]*${attrName}=["']${attrValue}["'][^>]*content=["']([^"']+)["'][^>]*>|<meta[^>]*content=["']([^"']+)["'][^>]*${attrName}=["']${attrValue}["'][^>]*>`,
    "i"
  );
  const match = html.match(rx);
  return match ? cleanArticleText(match[1] || match[2] || "") : "";
}

function extractFromHtml(html) {
  let ldBody = "";
  let ldDesc = "";
  let ldImage = "";

  const ldMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const lm of ldMatches) {
    try {
      const parsed = JSON.parse(lm[1]);
      const items = Array.isArray(parsed) ? parsed : parsed["@graph"] || [parsed];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        if (item.articleBody && typeof item.articleBody === "string" && item.articleBody.length > ldBody.length) {
          ldBody = cleanArticleText(item.articleBody);
        }
        if (item.description && typeof item.description === "string" && item.description.length > ldDesc.length) {
          ldDesc = cleanArticleText(item.description);
        }
        if (!ldImage && item.image) {
          if (typeof item.image === "string") ldImage = item.image;
          else if (Array.isArray(item.image) && item.image[0]) {
            ldImage = typeof item.image[0] === "string" ? item.image[0] : item.image[0]?.url || "";
          } else if (item.image.url) {
            ldImage = item.image.url;
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  const ogImage = extractMetaContent(html, "property", "og:image");
  const ogDesc = extractMetaContent(html, "property", "og:description");
  const metaDesc = extractMetaContent(html, "name", "description");

  // Prefer <article> or <main> scope if available for <p> extraction
  const articleScopeMatch =
    html.match(/<article\b[\s\S]*?<\/article>/i) ||
    html.match(/<main\b[\s\S]*?<\/main>/i);
  const scopeHtml = articleScopeMatch ? articleScopeMatch[0] : html;

  const pTags = [...scopeHtml.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => cleanArticleText(m[1]))
    .filter((p) => p.length >= 55 && !BOILERPLATE_RX.test(p));

  const combinedBody =
    ldBody.length >= 200
      ? ldBody
      : pTags.length >= 2
      ? pTags.join(" ")
      : [ldDesc, ogDesc, metaDesc, ...pTags].filter(Boolean).join(" ");

  return {
    bodyText: combinedBody,
    hasLdBody: ldBody.length >= 200,
    summaryDesc: ogDesc || ldDesc || metaDesc || "",
    pTags,
    image: normalizeImageUrl(ogImage || ldImage || ""),
  };
}

async function fetchArticleDetails({ url, title = "", description = "", source = "" }) {
  if (!url || !isSafePublicUrl(url)) {
    return buildFallbackDetails(title, description, source);
  }

  return getWithCache(`article:${url}`, ARTICLE_CACHE_TTL_MS, async () => {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        return buildFallbackDetails(title, description, source);
      }

      const html = await response.text();
      const extracted = extractFromHtml(html);

      const sourceText = extracted.bodyText || cleanArticleText(description);
      const sentences = splitIntoSentences(sourceText);

      if (sentences.length === 0) {
        const fb = buildFallbackDetails(title, extracted.summaryDesc || description, source);
        return { ...fb, image: extracted.image || fb.image };
      }

      // Build 3-4 crisp highlight bullet points from the strongest lead sentences
      const normalizedTitle = cleanArticleText(title).toLowerCase().slice(0, 40);
      const highlights = [];
      const seenHighlights = new Set();

      for (const sentence of sentences) {
        const trimmed = sentence.length > 220 ? `${sentence.slice(0, 217).trim()}...` : sentence;
        const norm = trimmed.toLowerCase().slice(0, 45);
        if (seenHighlights.has(norm)) continue;
        if (normalizedTitle && norm.startsWith(normalizedTitle.slice(0, 25))) continue;
        seenHighlights.add(norm);
        highlights.push(trimmed);
        if (highlights.length >= 4) break;
      }

      if (highlights.length === 0 && extracted.summaryDesc) {
        highlights.push(extracted.summaryDesc);
      }

      // Prefer clean JSON-LD articleBody sentences over <p> tags (avoids sidebar promos)
      const paragraphs = [];
      if (!extracted.hasLdBody && extracted.pTags.length >= 2) {
        let totalLen = 0;
        for (const p of extracted.pTags) {
          if (totalLen > 1200 || paragraphs.length >= 4) break;
          if (/^watch:/i.test(p) && p.length < 100) continue;
          paragraphs.push(p);
          totalLen += p.length;
        }
      }

      if (paragraphs.length === 0) {
        for (let i = 0; i < Math.min(sentences.length, 8); i += 2) {
          const chunk = [sentences[i], sentences[i + 1]].filter(Boolean).join(" ");
          if (chunk) paragraphs.push(chunk);
          if (paragraphs.length >= 4) break;
        }
      }

      const wordCount = sourceText.split(/\s+/).filter(Boolean).length;
      const mins = Math.max(1, Math.min(12, Math.round(wordCount / 200)));

      return {
        highlights,
        paragraphs,
        image: extracted.image || "",
        readingTime: `${mins} min read`,
      };
    } catch {
      return buildFallbackDetails(title, description, source);
    }
  });
}

module.exports = {
  isValidCategory,
  fetchCategoryNews,
  searchNews,
  fetchArticleDetails,
};
