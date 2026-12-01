const express = require("express");
const router = express.Router();

const CATEGORY_CONFIG = {
  latest:        { endpoint: "top-headlines", params: { country: "us" } },
  india:         { endpoint: "top-headlines", params: { country: "in" } },
  technology:    { endpoint: "top-headlines", params: { country: "us", category: "technology" } },
  sports:        { endpoint: "top-headlines", params: { country: "us", category: "sports" } },
  business:      { endpoint: "top-headlines", params: { country: "us", category: "business" } },
  entertainment: { endpoint: "top-headlines", params: { country: "us", category: "entertainment" } },
  world:    { endpoint: "everything", params: { q: "world OR international OR global", language: "en", sortBy: "publishedAt" } },
  ai:       { endpoint: "everything", params: { q: "artificial intelligence OR AI", language: "en", sortBy: "publishedAt" } },
  politics: { endpoint: "everything", params: { q: "politics OR election OR government", language: "en", sortBy: "publishedAt" } },
};

router.get("/", async (req, res) => {
  try {
    const key = (req.query.category || "latest").toLowerCase();
    const config = CATEGORY_CONFIG[key];

    if (!config) {
      return res.status(400).json({ message: "Invalid category" });
    }

    const url = new URL(`https://newsapi.org/v2/${config.endpoint}`);
    Object.entries(config.params).forEach(([k, v]) => url.searchParams.set(k, v));
    url.searchParams.set("pageSize", "20");
    url.searchParams.set("apiKey", process.env.NEWS_API_KEY);

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok || data.status !== "ok") {
      return res.status(response.status || 500).json({
        message: data.message || "Unable to fetch news",
      });
    }

    res.json(data.articles);
  } catch (error) {
    console.error("News API error:", error.message);
    res.status(500).json({ message: "Server error while fetching news" });
  }
});

module.exports = router;
