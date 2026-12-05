const db = require("../config/db");
const { fetchCategoryNews, searchNews } = require("./newsService");

const dbPromise = db.promise();

const CONTENT_CATEGORIES = [
  "india",
  "world",
  "politics",
  "technology",
  "ai",
  "sports",
  "business",
  "entertainment",
  "science",
];

const CATEGORY_LABELS = {
  india: "India",
  world: "World",
  politics: "Politics",
  technology: "Technology",
  ai: "AI",
  sports: "Sports",
  business: "Business",
  entertainment: "Entertainment",
  science: "Science",
};

const EVENT_WEIGHTS = {
  read_more: 3.5,
  search: 3.0,
  dwell: 2.5,
  click: 2.0,
  category_view: 0.8,
};

const EXPLICIT_INTEREST_WEIGHT = 4.0;
const HALF_LIFE_HOURS = 72;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "that", "this", "into", "over", "after",
  "about", "what", "when", "where", "who", "why", "how", "says", "said", "amid",
  "new", "more", "latest", "news", "read", "full", "will", "has", "have", "had",
  "are", "was", "were", "not", "but", "you", "your", "his", "her", "their", "our",
  "out", "off", "all", "can", "may", "now", "year", "years", "day", "days", "its",
  "than", "then", "also", "been", "being", "under", "above", "before", "during",
  "first", "last", "next", "only", "very", "just", "most", "some", "such", "there",
  "here", "they", "them", "she", "him", "while", "against", "between", "through",
  "could", "would", "should", "watch", "video", "report", "reports", "update",
  "coverage", "click", "story", "article", "complete",
]);

const SHORT_ALLOWED_TOKENS = new Set(["ai", "ev", "uk", "us", "5g", "6g", "it", "f1"]);

const CATEGORY_KEYWORD_HINTS = {
  ai: ["ai", "artificial", "intelligence", "chatgpt", "openai", "gemini", "claude", "llm", "machine", "learning", "neural", "copilot", "robotics", "deepmind", "nvidia"],
  technology: ["tech", "technology", "software", "smartphone", "iphone", "android", "apple", "google", "microsoft", "meta", "cyber", "chip", "semiconductor", "gadget", "laptop", "app"],
  science: ["science", "space", "isro", "nasa", "rocket", "satellite", "quantum", "research", "astronomy", "climate", "orbit", "lunar", "mars", "physics", "biology"],
  sports: ["cricket", "ipl", "match", "tournament", "world", "cup", "kohli", "rohit", "football", "fifa", "tennis", "chess", "gukesh", "olympics", "badminton", "goal", "wicket"],
  business: ["business", "economy", "market", "sensex", "nifty", "stock", "stocks", "rbi", "repo", "rate", "bank", "gdp", "inflation", "startup", "ipo", "trade", "rupee", "bitcoin"],
  politics: ["politics", "election", "parliament", "minister", "government", "bjp", "congress", "senate", "bill", "policy", "coalition", "alliance", "vote", "mp", "mla"],
  entertainment: ["movie", "film", "bollywood", "hollywood", "actor", "actress", "review", "box", "office", "netflix", "music", "trailer", "cinema", "series", "celebrity"],
  india: ["india", "indian", "delhi", "mumbai", "bengaluru", "chennai", "kolkata", "hyderabad", "maharashtra", "gujarat", "kerala", "punjab", "supreme", "court"],
  world: ["world", "global", "international", "ukraine", "russia", "china", "europe", "israel", "gaza", "trump", "un", "nato", "summit"],
};

function parseInterests(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function extractKeywords(text = "") {
  const tokens = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const unique = [];
  const seen = new Set();
  for (const token of tokens) {
    if (STOPWORDS.has(token)) continue;
    if (token.length < 3 && !SHORT_ALLOWED_TOKENS.has(token)) continue;
    if (/^\d+$/.test(token)) continue;
    if (!seen.has(token)) {
      seen.add(token);
      unique.push(token);
    }
  }
  return unique;
}

function inferCategoryFromText(text = "") {
  const tokens = new Set(extractKeywords(text));
  let bestCat = null;
  let bestHits = 0;

  for (const [cat, hints] of Object.entries(CATEGORY_KEYWORD_HINTS)) {
    let hits = 0;
    for (const hint of hints) {
      if (tokens.has(hint)) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestCat = cat;
    }
  }

  return bestHits > 0 ? bestCat : null;
}

function normalizeCategoryKey(rawCategory) {
  if (!rawCategory || typeof rawCategory !== "string") return null;
  const key = rawCategory.trim().toLowerCase();
  if (CONTENT_CATEGORIES.includes(key)) return key;
  return null;
}

async function isDuplicateRecentInteraction({
  userId,
  eventType,
  resolvedCategory,
  cleanQuery,
  cleanUrl,
}) {
  if ((eventType === "click" || eventType === "read_more" || eventType === "dwell") && cleanUrl) {
    const [rows] = await dbPromise.query(
      `SELECT id FROM user_interactions
       WHERE user_id = ? AND event_type = ? AND article_url = ?
         AND created_at >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
       LIMIT 1`,
      [userId, eventType, cleanUrl]
    );
    return rows.length > 0;
  }

  if (eventType === "category_view" && resolvedCategory) {
    const [rows] = await dbPromise.query(
      `SELECT id FROM user_interactions
       WHERE user_id = ? AND event_type = 'category_view' AND category = ?
         AND created_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
       LIMIT 1`,
      [userId, resolvedCategory]
    );
    return rows.length > 0;
  }

  if (eventType === "search" && cleanQuery) {
    const [rows] = await dbPromise.query(
      `SELECT id FROM user_interactions
       WHERE user_id = ? AND event_type = 'search' AND LOWER(query_text) = LOWER(?)
         AND created_at >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
       LIMIT 1`,
      [userId, cleanQuery]
    );
    return rows.length > 0;
  }

  return false;
}

async function recordInteraction({
  userId,
  eventType,
  category,
  queryText,
  articleTitle,
  articleDescription,
  articleUrl,
  sourceName,
}) {
  if (!Object.prototype.hasOwnProperty.call(EVENT_WEIGHTS, eventType)) {
    throw new Error(`Invalid eventType: ${eventType}`);
  }

  const weight = EVENT_WEIGHTS[eventType];
  let resolvedCategory = normalizeCategoryKey(category);
  if (!resolvedCategory) {
    resolvedCategory = inferCategoryFromText(
      `${queryText || ""} ${articleTitle || ""} ${articleDescription || ""}`
    );
  }

  const cleanQuery = queryText ? String(queryText).trim().slice(0, 255) : null;
  const cleanTitle = articleTitle ? String(articleTitle).trim().slice(0, 500) : null;
  const cleanUrl = articleUrl ? String(articleUrl).trim().slice(0, 700) : null;
  const cleanSource = sourceName ? String(sourceName).trim().slice(0, 120) : null;

  const isDuplicate = await isDuplicateRecentInteraction({
    userId,
    eventType,
    resolvedCategory,
    cleanQuery,
    cleanUrl,
  });
  if (isDuplicate) {
    return { skippedDuplicate: true };
  }

  await dbPromise.query(
    `INSERT INTO user_interactions
      (user_id, event_type, category, query_text, article_title, article_url, source_name, weight)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      eventType,
      resolvedCategory,
      cleanQuery,
      cleanTitle,
      cleanUrl,
      cleanSource,
      weight,
    ]
  );

  return { skippedDuplicate: false };
}

async function buildUserProfile(user) {
  const explicitInterests = parseInterests(user.interests)
    .map((item) => normalizeCategoryKey(item))
    .filter(Boolean);

  const [interactions] = await dbPromise.query(
    `SELECT event_type, category, query_text, article_title, article_url, source_name, weight, created_at
     FROM user_interactions
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 250`,
    [user.id]
  );

  const categoryScores = {};
  CONTENT_CATEGORIES.forEach((cat) => {
    categoryScores[cat] = 0;
  });

  // Baseline from explicitly selected interests
  for (const cat of explicitInterests) {
    categoryScores[cat] += EXPLICIT_INTEREST_WEIGHT;
  }

  const keywordScores = new Map();
  const searchedKeywordSet = new Set();
  const sourceScores = new Map();
  const recentClickedUrls = new Set();
  const recentSearches = [];
  const seenSearchStrings = new Set();

  const nowMs = Date.now();

  for (const row of interactions) {
    const ageHours = Math.max(0, (nowMs - new Date(row.created_at).getTime()) / (1000 * 3600));
    const decay = Math.pow(0.5, ageHours / HALF_LIFE_HOURS);
    const effectiveWeight = Number(row.weight || 1) * decay;

    if (row.article_url && (row.event_type === "click" || row.event_type === "read_more" || row.event_type === "dwell")) {
      recentClickedUrls.add(row.article_url);
    }

    // Category signal
    let catKey = normalizeCategoryKey(row.category);
    if (!catKey) {
      catKey = inferCategoryFromText(`${row.query_text || ""} ${row.article_title || ""}`);
    }
    if (catKey) {
      categoryScores[catKey] = (categoryScores[catKey] || 0) + effectiveWeight;
    }

    // Search query keywords carry strong topical intent
    if (row.event_type === "search" && row.query_text) {
      const cleanQuery = row.query_text.trim();
      const lowerQuery = cleanQuery.toLowerCase();
      if (cleanQuery && !seenSearchStrings.has(lowerQuery)) {
        seenSearchStrings.add(lowerQuery);
        recentSearches.push(cleanQuery);
      }

      const queryTokens = extractKeywords(cleanQuery);
      for (const token of queryTokens) {
        searchedKeywordSet.add(token);
        keywordScores.set(token, (keywordScores.get(token) || 0) + effectiveWeight * 1.4);
      }
    }

    // Article title keywords
    if (row.article_title) {
      const titleTokens = extractKeywords(row.article_title);
      for (const token of titleTokens.slice(0, 8)) {
        keywordScores.set(token, (keywordScores.get(token) || 0) + effectiveWeight * 0.45);
      }
    }

    // Preferred source affinity
    if (row.source_name && row.event_type !== "category_view") {
      sourceScores.set(row.source_name, (sourceScores.get(row.source_name) || 0) + effectiveWeight * 0.35);
    }
  }

  const totalCatScore = Object.values(categoryScores).reduce((sum, v) => sum + v, 0);
  const rankedCategories = Object.entries(categoryScores)
    .map(([category, score]) => ({
      category,
      label: CATEGORY_LABELS[category],
      score: Number(score.toFixed(2)),
      sharePercent: totalCatScore > 0 ? Math.round((score / totalCatScore) * 100) : 0,
    }))
    .sort((a, b) => b.score - a.score);

  const rankedKeywords = [...keywordScores.entries()]
    .map(([keyword, score]) => ({
      keyword,
      score: Number(score.toFixed(2)),
      fromSearch: searchedKeywordSet.has(keyword),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);

  return {
    explicitInterests,
    totalInteractions: interactions.length,
    isColdStart: totalCatScore === 0 && rankedKeywords.length === 0,
    categoryScores,
    rankedCategories,
    keywordScores,
    searchedKeywordSet,
    rankedKeywords,
    sourceScores,
    recentClickedUrls,
    recentSearches: recentSearches.slice(0, 2),
  };
}

function interleave70_30(interestList, exploreList, limit) {
  const combined = [];
  let i = 0;
  let e = 0;

  // Pattern: 2-3 interest items, then 1 explore item (~70% / 30% rhythm)
  while (combined.length < limit && (i < interestList.length || e < exploreList.length)) {
    for (let k = 0; k < 2 && i < interestList.length && combined.length < limit; k += 1) {
      combined.push(interestList[i++]);
    }
    if (e < exploreList.length && combined.length < limit) {
      combined.push(exploreList[e++]);
    }
    if (i < interestList.length && combined.length < limit && i % 3 === 0) {
      combined.push(interestList[i++]);
    }
  }

  return combined;
}

async function getPersonalizedRecommendations(user, limit = 20) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 6), 30);
  const profile = await buildUserProfile(user);

  // Fetch all 9 categories + top recent search queries in parallel (fast due to 10m cache)
  const categoryPromises = CONTENT_CATEGORIES.map(async (cat) => {
    const items = await fetchCategoryNews(cat);
    return items.map((item) => ({
      ...item,
      categoryKey: cat,
      categoryLabel: CATEGORY_LABELS[cat],
    }));
  });

  const searchPromises = profile.recentSearches.map(async (query) => {
    const items = await searchNews(query);
    const inferredCat = inferCategoryFromText(query) || "technology";
    return items.slice(0, 8).map((item) => ({
      ...item,
      categoryKey: inferCategoryFromText(`${item.title} ${item.description}`) || inferredCat,
      categoryLabel:
        CATEGORY_LABELS[inferCategoryFromText(`${item.title} ${item.description}`) || inferredCat],
      fromSearchQuery: query,
    }));
  });

  const settled = await Promise.allSettled([...categoryPromises, ...searchPromises]);
  const rawCandidates = [];
  for (const res of settled) {
    if (res.status === "fulfilled" && Array.isArray(res.value)) {
      rawCandidates.push(...res.value);
    }
  }

  // Deduplicate candidates and skip articles already clicked by this user
  const seenUrls = new Set();
  const seenTitles = new Set();
  const candidates = [];

  for (const item of rawCandidates) {
    if (!item || !item.url || !item.title) continue;
    if (profile.recentClickedUrls.has(item.url)) continue;

    const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 55);
    if (seenUrls.has(item.url) || (normTitle && seenTitles.has(normTitle))) continue;

    seenUrls.add(item.url);
    if (normTitle) seenTitles.add(normTitle);
    candidates.push(item);
  }

  const maxCatScore = Math.max(1, ...Object.values(profile.categoryScores));
  const maxKwScore = Math.max(1, ...(profile.rankedKeywords.map((k) => k.score)));
  const maxSrcScore = Math.max(1, ...profile.sourceScores.values());

  // Cold start fallback: balanced mix across all categories
  if (profile.isColdStart) {
    const interestCount = Math.round(safeLimit * 0.7);
    const perCat = [];
    const byCat = new Map();
    for (const c of candidates) {
      if (!byCat.has(c.categoryKey)) byCat.set(c.categoryKey, []);
      byCat.get(c.categoryKey).push(c);
    }
    let idx = 0;
    while (perCat.length < safeLimit) {
      let added = false;
      for (const cat of CONTENT_CATEGORIES) {
        const list = byCat.get(cat) || [];
        if (idx < list.length) {
          const isInterestSlot = perCat.length < interestCount;
          perCat.push({
            ...list[idx],
            recommendationType: isInterestSlot ? "interest" : "explore",
            recommendationReason: `Trending in ${list[idx].categoryLabel}`,
          });
          added = true;
          if (perCat.length >= safeLimit) break;
        }
      }
      if (!added) break;
      idx += 1;
    }

    return {
      articles: perCat,
      profileSummary: {
        isColdStart: true,
        totalInteractions: 0,
        interestShare: 70,
        exploreShare: 30,
        topCategories: [],
        topKeywords: [],
        preferredSources: [],
      },
    };
  }

  // Score every candidate article
  const scored = candidates.map((article) => {
    const catNorm = (profile.categoryScores[article.categoryKey] || 0) / maxCatScore;
    const textTokens = extractKeywords(`${article.title} ${article.description}`);

    let kwWeightSum = 0;
    let bestMatchedKeyword = null;
    let bestMatchedKwScore = 0;
    let matchedFromSearch = false;

    for (const token of textTokens) {
      const kwScore = profile.keywordScores.get(token);
      if (kwScore) {
        kwWeightSum += kwScore;
        if (kwScore > bestMatchedKwScore) {
          bestMatchedKwScore = kwScore;
          bestMatchedKeyword = token;
          matchedFromSearch = profile.searchedKeywordSet.has(token);
        }
      }
    }

    const kwNorm = Math.min(1, kwWeightSum / (maxKwScore * 1.8));
    const srcNorm = (profile.sourceScores.get(article.source?.name) || 0) / maxSrcScore;
    const searchBonus = article.fromSearchQuery ? 0.1 : 0;
    const imageBonus = article.urlToImage ? 0.04 : 0;

    const ageHours = Math.max(0, (Date.now() - new Date(article.publishedAt).getTime()) / (1000 * 3600));
    const recencyNorm = Math.max(0, 1 - ageHours / 72) * 0.06;

    // Normalized weighted score in [0, 1]
    const interestScore =
      catNorm * 0.4 + kwNorm * 0.3 + srcNorm * 0.1 + searchBonus + imageBonus + recencyNorm;

    return {
      ...article,
      interestScore,
      catRawScore: profile.categoryScores[article.categoryKey] || 0,
      bestMatchedKeyword,
      matchedFromSearch,
    };
  });

  const interestTarget = Math.round(safeLimit * 0.7); // 70%
  const exploreTarget = safeLimit - interestTarget; // 30%

  // 70% Interest Pool: top scored articles matching user's interests/searches/clicks
  const interestCandidates = scored
    .filter((a) => a.catRawScore > 0 || a.bestMatchedKeyword || a.fromSearchQuery)
    .sort((a, b) => b.interestScore - a.interestScore);

  const interestPool = [];
  const interestCatCount = new Map();
  const usedUrls = new Set();

  // First pass with category balance cap so multiple interests get represented
  const activeInterestCats = profile.rankedCategories.filter((c) => c.score > 0).length;
  const maxPerInterestCat = activeInterestCats <= 1 ? interestTarget : Math.max(5, Math.ceil(interestTarget * 0.55));

  for (const item of interestCandidates) {
    if (interestPool.length >= interestTarget) break;
    const count = interestCatCount.get(item.categoryKey) || 0;
    if (count >= maxPerInterestCat) continue;

    let reason = `Matches your interest in ${item.categoryLabel}`;
    if (item.fromSearchQuery) {
      reason = `Based on your search "${item.fromSearchQuery}"`;
    } else if (item.bestMatchedKeyword && item.matchedFromSearch) {
      reason = `Based on your search "${item.bestMatchedKeyword}"`;
    } else if (item.bestMatchedKeyword) {
      reason = `Similar to "${item.bestMatchedKeyword}" news you read`;
    }

    interestPool.push({
      ...item,
      recommendationType: "interest",
      recommendationReason: reason,
    });
    interestCatCount.set(item.categoryKey, count + 1);
    usedUrls.add(item.url);
  }

  // Second pass if cap left fewer than interestTarget
  for (const item of interestCandidates) {
    if (interestPool.length >= interestTarget) break;
    if (usedUrls.has(item.url)) continue;

    interestPool.push({
      ...item,
      recommendationType: "interest",
      recommendationReason: `Recommended in ${item.categoryLabel}`,
    });
    usedUrls.add(item.url);
  }

  // 30% Exploration Pool (and backfill up to safeLimit if interestPool was smaller than interestTarget)
  const effectiveExploreTarget = Math.max(exploreTarget, safeLimit - interestPool.length);
  const sortedExploreCats = [...profile.rankedCategories]
    .sort((a, b) => a.score - b.score)
    .map((c) => c.category);

  const explorePool = [];
  const unusedByCat = new Map();
  for (const cat of sortedExploreCats) {
    const items = scored
      .filter((a) => a.categoryKey === cat && !usedUrls.has(a.url))
      .sort((a, b) => {
        const imgDiff = (b.urlToImage ? 1 : 0) - (a.urlToImage ? 1 : 0);
        if (imgDiff !== 0) return imgDiff;
        return new Date(b.publishedAt) - new Date(a.publishedAt);
      });
    unusedByCat.set(cat, items);
  }

  // Round-robin pick from least-explored categories first
  let round = 0;
  while (explorePool.length < effectiveExploreTarget) {
    let pickedThisRound = false;
    for (const cat of sortedExploreCats) {
      if (explorePool.length >= effectiveExploreTarget) break;
      const list = unusedByCat.get(cat) || [];
      if (round < list.length) {
        const item = list[round];
        if (!usedUrls.has(item.url)) {
          explorePool.push({
            ...item,
            recommendationType: "explore",
            recommendationReason: `Explore ${item.categoryLabel}`,
          });
          usedUrls.add(item.url);
          pickedThisRound = true;
        }
      }
    }
    if (!pickedThisRound) break;
    round += 1;
  }

  const finalArticles = interleave70_30(interestPool, explorePool, safeLimit).map(
    ({
      interestScore,
      catRawScore,
      bestMatchedKeyword,
      matchedFromSearch,
      fromSearchQuery,
      categoryKey,
      ...publicFields
    }) => ({
      ...publicFields,
      category: publicFields.categoryLabel,
    })
  );

  const preferredSources = [...profile.sourceScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name]) => name);

  return {
    articles: finalArticles,
    profileSummary: {
      isColdStart: false,
      totalInteractions: profile.totalInteractions,
      interestShare: Math.round((interestPool.length / Math.max(1, finalArticles.length)) * 100),
      exploreShare: Math.round((explorePool.length / Math.max(1, finalArticles.length)) * 100),
      topCategories: profile.rankedCategories.filter((c) => c.score > 0).slice(0, 5),
      topKeywords: profile.rankedKeywords.slice(0, 8),
      preferredSources,
    },
  };
}

async function getUserInterestProfile(user) {
  const profile = await buildUserProfile(user);
  return {
    isColdStart: profile.isColdStart,
    totalInteractions: profile.totalInteractions,
    topCategories: profile.rankedCategories.filter((c) => c.score > 0),
    topKeywords: profile.rankedKeywords.slice(0, 10),
    preferredSources: [...profile.sourceScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name]) => name),
  };
}

module.exports = {
  recordInteraction,
  getPersonalizedRecommendations,
  getUserInterestProfile,
  // Exported for unit testing
  extractKeywords,
  inferCategoryFromText,
  interleave70_30,
};
