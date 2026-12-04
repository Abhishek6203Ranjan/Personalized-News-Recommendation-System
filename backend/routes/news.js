const express = require("express");
const router = express.Router();
const {
  isValidCategory,
  fetchCategoryNews,
  searchNews,
  fetchArticleDetails,
} = require("../services/newsService");

router.get("/article", async (req, res) => {
  try {
    const url = (req.query.url || "").trim();
    const title = (req.query.title || "").trim();
    const description = (req.query.description || "").trim();
    const source = (req.query.source || "").trim();

    if (!url) {
      return res.status(400).json({ message: "Article URL is required" });
    }

    const details = await fetchArticleDetails({ url, title, description, source });
    return res.json(details);
  } catch (error) {
    console.error("Article details error:", error.message);
    return res.status(500).json({ message: "Unable to load article highlights" });
  }
});

router.get("/search", async (req, res) => {
  try {
    const query = (req.query.q || "").trim();
    if (!query) {
      return res.status(400).json({ message: "Search query is required" });
    }

    const articles = await searchNews(query);
    return res.json(articles);
  } catch (error) {
    console.error("News search error:", error.message);
    return res.status(500).json({ message: "Server error while searching news" });
  }
});

router.get("/", async (req, res) => {
  try {
    const key = (req.query.category || "latest").toLowerCase();

    if (!isValidCategory(key)) {
      return res.status(400).json({ message: "Invalid category" });
    }

    const articles = await fetchCategoryNews(key);
    if (!articles || articles.length === 0) {
      return res.status(502).json({ message: "Unable to fetch news from feeds right now" });
    }

    return res.json(articles);
  } catch (error) {
    console.error("News service error:", error.message);
    return res.status(500).json({ message: "Server error while fetching news" });
  }
});

module.exports = router;
