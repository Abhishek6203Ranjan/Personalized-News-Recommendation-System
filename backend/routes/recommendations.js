const express = require("express");
const db = require("../config/db");
const { requireAuth } = require("../middleware/auth");
const {
  recordInteraction,
  getPersonalizedRecommendations,
  getUserInterestProfile,
} = require("../services/recommendationService");

const router = express.Router();
const dbPromise = db.promise();

router.use(requireAuth);

async function getAuthenticatedUser(rawUserId) {
  const userId = Number(rawUserId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return null;
  }
  const [rows] = await dbPromise.query(
    "SELECT id, name, email, phone, interests FROM users WHERE id = ? LIMIT 1",
    [userId]
  );
  return rows[0] || null;
}

router.post("/track", async (req, res) => {
  try {
    const {
      eventType,
      category,
      queryText,
      articleTitle,
      articleDescription,
      articleUrl,
      sourceName,
    } = req.body;

    const user = await getAuthenticatedUser(req.auth.userId);
    if (!user) {
      return res.status(401).json({ message: "Login required for personalized tracking" });
    }

    await recordInteraction({
      userId: user.id,
      eventType,
      category,
      queryText,
      articleTitle,
      articleDescription,
      articleUrl,
      sourceName,
    });

    return res.status(201).json({ message: "Interaction tracked" });
  } catch (error) {
    console.error("Track interaction error:", error.message);
    return res.status(400).json({ message: error.message || "Unable to track interaction" });
  }
});

router.get("/profile", async (req, res) => {
  try {
    const user = await getAuthenticatedUser(req.auth.userId);
    if (!user) {
      return res.status(401).json({ message: "Login required to view interest profile" });
    }

    const profile = await getUserInterestProfile(user);
    return res.json(profile);
  } catch (error) {
    console.error("Profile error:", error.message);
    return res.status(500).json({ message: "Unable to load interest profile" });
  }
});

router.get("/", async (req, res) => {
  try {
    const user = await getAuthenticatedUser(req.auth.userId);
    if (!user) {
      return res.status(401).json({ message: "Login required for personalized recommendations" });
    }

    const result = await getPersonalizedRecommendations(user, req.query.limit || 20);
    return res.json(result);
  } catch (error) {
    console.error("Recommendation error:", error.message);
    return res.status(500).json({ message: "Unable to build recommendations" });
  }
});

module.exports = router;
