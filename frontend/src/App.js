import { useState, useEffect, useRef, useCallback } from "react";
import "./App.css";
import { API_BASE, getAuthHeaders } from "./config";
import NewsCard from "./components/NewsCard";
import LoginModal from "./components/LoginModal";
import SignUpModal from "./components/SignUpModal";
import ForgotPasswordModal from "./components/ForgotPasswordModal";
import InterestSelection from "./InterestSelection";

const DEFAULT_HOME_SECTIONS = ["India", "Technology", "AI", "Sports"];
const NAV_CATEGORIES = [
    "Home",
    "India",
    "World",
    "Politics",
    "Technology",
    "AI",
    "Sports",
    "Business",
    "Entertainment",
    "Science"
];

const getCategoryKey = (cat) => (cat === "Home" ? "latest" : cat.toLowerCase());

function formatArticles(articles, fallbackCategory) {
    if (!Array.isArray(articles)) return [];
    return articles.map((article) => ({
        title: article.title || "No title available",
        description: article.description || "No description available",
        image: article.urlToImage || "",
        category: article.category || fallbackCategory,
        source: article.source?.name || "Unknown source",
        date: article.publishedAt
            ? new Date(article.publishedAt).toLocaleDateString()
            : "Recently",
        url: article.url,
        recommendationType: article.recommendationType || null,
        recommendationReason: article.recommendationReason || null
    }));
}

function getInitialInterests(user) {
    if (user && Array.isArray(user.interests) && user.interests.length > 0) {
        return user.interests;
    }
    try {
        const saved = localStorage.getItem("guestInterests");
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function loadStoredAuth() {
    try {
        const savedUser = localStorage.getItem("loggedInUser");
        const savedToken = localStorage.getItem("authToken");
        if (!savedUser || !savedToken) {
            localStorage.removeItem("loggedInUser");
            localStorage.removeItem("authToken");
            return { user: null, token: "" };
        }
        return { user: JSON.parse(savedUser), token: savedToken };
    } catch {
        return { user: null, token: "" };
    }
}

function App() {
    const initialAuthRef = useRef(loadStoredAuth());
    const [loggedInUser, setLoggedInUser] = useState(initialAuthRef.current.user);
    const [authToken, setAuthToken] = useState(initialAuthRef.current.token);

    const [userInterests, setUserInterests] = useState(() =>
        getInitialInterests(initialAuthRef.current.user)
    );
    const [selectedCategory, setSelectedCategory] = useState("Home");
    const [searchQuery, setSearchQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const [selectedNews, setSelectedNews] = useState(null);
    const [detailImgFailed, setDetailImgFailed] = useState(false);
    const [articleDetails, setArticleDetails] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [showFullParagraph, setShowFullParagraph] = useState(false);

    const [showLogin, setShowLogin] = useState(false);
    const [showSignup, setShowSignup] = useState(false);
    const [showForgotPassword, setShowForgotPassword] = useState(false);
    const [showInterests, setShowInterests] = useState(false);

    const [newsByCategory, setNewsByCategory] = useState({});
    const [loadingByCategory, setLoadingByCategory] = useState({});
    const [errorByCategory, setErrorByCategory] = useState({});

    const [recommendedNews, setRecommendedNews] = useState([]);
    const [profileSummary, setProfileSummary] = useState(null);
    const [recLoading, setRecLoading] = useState(false);
    const [recError, setRecError] = useState("");

    const [searchResults, setSearchResults] = useState([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [searchError, setSearchError] = useState("");

    const newsByCategoryRef = useRef({});
    const inFlightRef = useRef(new Set());
    const dwellSentRef = useRef(new Set());
    const pendingRecRefreshRef = useRef(false);

    useEffect(() => {
        newsByCategoryRef.current = newsByCategory;
    }, [newsByCategory]);

    const homeSections =
        userInterests.length > 0 ? userInterests : DEFAULT_HOME_SECTIONS;

    const handleLogout = useCallback(() => {
        localStorage.removeItem("loggedInUser");
        localStorage.removeItem("authToken");
        dwellSentRef.current.clear();
        pendingRecRefreshRef.current = false;
        setLoggedInUser(null);
        setAuthToken("");
        setRecommendedNews([]);
        setProfileSummary(null);
        setRecError("");
        setSelectedNews(null);
        setArticleDetails(null);
        setSearchResults([]);
        setUserInterests(getInitialInterests(null));
    }, []);

    const loadRecommendations = useCallback(
        async (tokenToUse) => {
            if (!tokenToUse) {
                setRecommendedNews([]);
                setProfileSummary(null);
                return;
            }

            setRecLoading(true);
            setRecError("");
            try {
                const response = await fetch(
                    `${API_BASE}/api/recommendations?limit=18`,
                    {
                        headers: getAuthHeaders(tokenToUse)
                    }
                );
                const data = await response.json();
                if (response.status === 401) {
                    handleLogout();
                    return;
                }
                if (!response.ok) {
                    throw new Error(data.message || "Unable to load recommendations");
                }
                setRecommendedNews(formatArticles(data.articles, "For You"));
                setProfileSummary(data.profileSummary || null);
            } catch (err) {
                setRecError(err.message || "Unable to load personalized feed");
            } finally {
                setRecLoading(false);
            }
        },
        [handleLogout]
    );

    const trackUserEvent = useCallback(
        async (eventPayload, refreshAfter = true) => {
            if (!loggedInUser?.id || !authToken) return;

            try {
                const response = await fetch(`${API_BASE}/api/recommendations/track`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        ...getAuthHeaders(authToken)
                    },
                    body: JSON.stringify(eventPayload)
                });
                if (response.status === 401) {
                    handleLogout();
                    return;
                }
                if (refreshAfter) {
                    loadRecommendations(authToken);
                } else {
                    pendingRecRefreshRef.current = true;
                }
            } catch (err) {
                console.error("Tracking error:", err);
            }
        },
        [loggedInUser, authToken, loadRecommendations, handleLogout]
    );

    const loadCategoryNews = useCallback(async (categoryName, forceRetry = false) => {
        const key = getCategoryKey(categoryName);
        if ((!forceRetry && newsByCategoryRef.current[key]) || inFlightRef.current.has(key)) {
            return;
        }

        inFlightRef.current.add(key);
        setLoadingByCategory((prev) => ({ ...prev, [key]: true }));
        setErrorByCategory((prev) => ({ ...prev, [key]: "" }));

        try {
            const response = await fetch(
                `${API_BASE}/api/news?category=${encodeURIComponent(key)}`
            );
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || "News fetch failed");
            }

            const formatted = formatArticles(
                data,
                categoryName === "Home" ? "Latest" : categoryName
            );
            setNewsByCategory((prev) => ({ ...prev, [key]: formatted }));
        } catch (err) {
            setErrorByCategory((prev) => ({
                ...prev,
                [key]: err.message || "Something went wrong"
            }));
        } finally {
            inFlightRef.current.delete(key);
            setLoadingByCategory((prev) => ({ ...prev, [key]: false }));
        }
    }, []);

    useEffect(() => {
        if (loggedInUser?.id && authToken) {
            loadRecommendations(authToken);
        } else {
            setRecommendedNews([]);
            setProfileSummary(null);
        }
    }, [loggedInUser, authToken, loadRecommendations]);

    useEffect(() => {
        if (selectedCategory === "Search") return;

        if (selectedCategory === "Home") {
            loadCategoryNews("Home");
            homeSections.forEach((section) => {
                loadCategoryNews(section);
            });
            return;
        }

        loadCategoryNews(selectedCategory);
    }, [selectedCategory, homeSections, loadCategoryNews]);

    // Track meaningful reading dwell time (6+ seconds on detail view) for logged-in users
    useEffect(() => {
        if (!loggedInUser?.id || !authToken || !selectedNews?.url) return;
        if (dwellSentRef.current.has(selectedNews.url)) return;

        const timer = setTimeout(() => {
            dwellSentRef.current.add(selectedNews.url);
            trackUserEvent(
                {
                    eventType: "dwell",
                    category: selectedNews.category,
                    articleTitle: selectedNews.title,
                    articleDescription: selectedNews.description,
                    articleUrl: selectedNews.url,
                    sourceName: selectedNews.source
                },
                false
            );
        }, 6000);

        return () => clearTimeout(timer);
    }, [selectedNews, loggedInUser, authToken, trackUserEvent]);

    const handleArticleClick = async (article) => {
        setSelectedNews(article);
        setDetailImgFailed(false);
        setArticleDetails(null);
        setShowFullParagraph(false);

        if (loggedInUser?.id && authToken) {
            trackUserEvent(
                {
                    eventType: "click",
                    category: article.category,
                    articleTitle: article.title,
                    articleDescription: article.description,
                    articleUrl: article.url,
                    sourceName: article.source
                },
                false
            );
        }

        if (!article?.url) return;

        setDetailsLoading(true);
        try {
            const params = new URLSearchParams({
                url: article.url,
                title: article.title || "",
                description: article.description || "",
                source: article.source || ""
            });
            const response = await fetch(`${API_BASE}/api/news/article?${params.toString()}`);
            if (response.ok) {
                const details = await response.json();
                setArticleDetails(details);
            }
        } catch (err) {
            console.error("Failed to load article highlights:", err);
        } finally {
            setDetailsLoading(false);
        }
    };

    const handleBackFromArticle = () => {
        setSelectedNews(null);
        setDetailImgFailed(false);
        setArticleDetails(null);
        setShowFullParagraph(false);
        if (pendingRecRefreshRef.current && authToken) {
            pendingRecRefreshRef.current = false;
            loadRecommendations(authToken);
        }
    };

    const handleReadMoreClick = (article) => {
        if (loggedInUser?.id && authToken) {
            trackUserEvent(
                {
                    eventType: "read_more",
                    category: article.category,
                    articleTitle: article.title,
                    articleDescription: article.description,
                    articleUrl: article.url,
                    sourceName: article.source
                },
                false
            );
        }
    };

    const handleCategorySelect = (category) => {
        setSelectedNews(null);
        setDetailImgFailed(false);
        setSelectedCategory(category);
        if (loggedInUser?.id && authToken && category !== "Home" && category !== "Search") {
            trackUserEvent(
                {
                    eventType: "category_view",
                    category
                },
                false
            );
        }
        if (category === "Home" && pendingRecRefreshRef.current && authToken) {
            pendingRecRefreshRef.current = false;
            loadRecommendations(authToken);
        }
    };

    const handleSearch = async (e) => {
        e.preventDefault();
        const trimmed = searchQuery.trim();
        setSelectedNews(null);
        setDetailImgFailed(false);
        setSelectedCategory("Search");
        setSubmittedQuery(trimmed);

        if (!trimmed) {
            setSearchResults([]);
            setSearchError("Please enter a keyword to search.");
            return;
        }

        if (loggedInUser?.id && authToken) {
            trackUserEvent(
                {
                    eventType: "search",
                    queryText: trimmed
                },
                true
            );
        }

        setSearchLoading(true);
        setSearchError("");

        try {
            const response = await fetch(
                `${API_BASE}/api/news/search?q=${encodeURIComponent(trimmed)}`
            );
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.message || "Search failed");
            }
            setSearchResults(formatArticles(data, "Search"));
        } catch (err) {
            setSearchResults([]);
            setSearchError(err.message || "Unable to search news");
        } finally {
            setSearchLoading(false);
        }
    };

    const handleSaveInterests = async (selected) => {
        setUserInterests(selected);
        setShowInterests(false);

        if (loggedInUser && authToken) {
            const updatedUser = { ...loggedInUser, interests: selected };
            setLoggedInUser(updatedUser);
            localStorage.setItem("loggedInUser", JSON.stringify(updatedUser));

            try {
                const response = await fetch(`${API_BASE}/api/auth/interests`, {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json",
                        ...getAuthHeaders(authToken)
                    },
                    body: JSON.stringify({ interests: selected })
                });
                if (response.status === 401) {
                    handleLogout();
                    return;
                }
                loadRecommendations(authToken);
            } catch (err) {
                console.error("Failed to persist interests:", err);
            }
        } else {
            localStorage.setItem("guestInterests", JSON.stringify(selected));
        }
    };

    const handleLoginSuccess = (user, token) => {
        dwellSentRef.current.clear();
        pendingRecRefreshRef.current = false;
        setAuthToken(token);
        setLoggedInUser(user);
        setShowLogin(false);
        const savedInterests = Array.isArray(user.interests) ? user.interests : [];
        if (savedInterests.length > 0) {
            setUserInterests(savedInterests);
        } else {
            setShowInterests(true);
        }
    };

    const renderCategoryGrid = (categoryName, limit = null) => {
        const key = getCategoryKey(categoryName);
        const isLoading = loadingByCategory[key];
        const errorMsg = errorByCategory[key];
        const articles = newsByCategory[key] || [];
        const visibleArticles = limit ? articles.slice(0, limit) : articles;

        if (isLoading && articles.length === 0) {
            return <p>Loading news...</p>;
        }
        if (errorMsg) {
            return (
                <div className="category-error">
                    <p>{errorMsg}</p>
                    <button
                        type="button"
                        className="interests-btn"
                        onClick={() => loadCategoryNews(categoryName, true)}
                    >
                        Retry
                    </button>
                </div>
            );
        }
        if (visibleArticles.length === 0) {
            return <p>No news available.</p>;
        }

        return visibleArticles.map((article, index) => (
            <NewsCard
                key={article.url || `${key}-${index}`}
                news={article}
                onClick={handleArticleClick}
            />
        ));
    };

    const detailImageUrl = selectedNews?.image || articleDetails?.image;

    return (
        <div className="app">
            {loggedInUser && (
                <h2 className="welcome-heading">Hi, {loggedInUser.name} 👋</h2>
            )}

            <header className="header">
                <div
                    className="logo"
                    style={{ cursor: "pointer" }}
                    onClick={() => handleCategorySelect("Home")}
                >
                    Newsly
                </div>

                <form className="search-box" onSubmit={handleSearch}>
                    <input
                        type="text"
                        placeholder="Search news..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <button type="submit">Search</button>
                </form>

                <div className="header-actions">
                    <button
                        type="button"
                        className="interests-btn"
                        onClick={() => setShowInterests(true)}
                    >
                        Interests
                    </button>

                    {loggedInUser ? (
                        <button
                            type="button"
                            className="login-btn"
                            onClick={handleLogout}
                        >
                            Logout
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="login-btn"
                            onClick={() => setShowLogin(true)}
                        >
                            Login
                        </button>
                    )}
                </div>
            </header>

            <nav className="category-nav">
                {NAV_CATEGORIES.map((category) => (
                    <button
                        type="button"
                        key={category}
                        className={selectedCategory === category ? "active-category" : ""}
                        onClick={() => handleCategorySelect(category)}
                    >
                        {category}
                    </button>
                ))}
            </nav>

            <main className="main-content">
                {selectedNews ? (
                    <section className="news-detail">
                        <button
                            type="button"
                            className="back-btn"
                            onClick={handleBackFromArticle}
                        >
                            ← Back to News
                        </button>

                        <div className="news-detail-card">
                            <div className="news-detail-info">
                                <span>{selectedNews.category}</span>
                                <span>
                                    {selectedNews.date}
                                    {articleDetails?.readingTime
                                        ? ` · ${articleDetails.readingTime}`
                                        : ""}
                                </span>
                            </div>

                            <h1>{selectedNews.title}</h1>

                            <div className="news-detail-source">
                                Source: {selectedNews.source}
                            </div>

                            {detailImageUrl && !detailImgFailed && (
                                <img
                                    key={detailImageUrl}
                                    className="news-detail-image"
                                    src={detailImageUrl}
                                    alt={selectedNews.title}
                                    onError={() => setDetailImgFailed(true)}
                                />
                            )}

                            <div className="highlights-box">
                                <div className="highlights-header">
                                    <h3>Key Highlights</h3>
                                    {detailsLoading && (
                                        <span className="highlights-loading">
                                            Loading key points...
                                        </span>
                                    )}
                                </div>

                                {articleDetails?.highlights?.length > 0 ? (
                                    <ul className="highlights-list">
                                        {articleDetails.highlights.map((point, idx) => (
                                            <li key={idx}>{point}</li>
                                        ))}
                                    </ul>
                                ) : (
                                    <ul className="highlights-list">
                                        <li>{selectedNews.description}</li>
                                    </ul>
                                )}
                            </div>

                            {showFullParagraph && (
                                <div className="full-paragraph-box">
                                    <h4>Full Story Overview</h4>
                                    {articleDetails?.paragraphs?.length > 0 ? (
                                        articleDetails.paragraphs.map((para, idx) => (
                                            <p key={idx} className="news-detail-description">
                                                {para}
                                            </p>
                                        ))
                                    ) : (
                                        <p className="news-detail-description">
                                            {selectedNews.description}
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="detail-actions">
                                <button
                                    type="button"
                                    className="toggle-paragraph-btn"
                                    onClick={() => setShowFullParagraph((prev) => !prev)}
                                    disabled={detailsLoading}
                                >
                                    {showFullParagraph
                                        ? "Hide Whole Paragraph ↑"
                                        : "Read Whole Paragraph ↓"}
                                </button>

                                {selectedNews.url && (
                                    <a
                                        className="read-more-link"
                                        href={selectedNews.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => handleReadMoreClick(selectedNews)}
                                    >
                                        Read Original News on {selectedNews.source} ↗
                                    </a>
                                )}
                            </div>
                        </div>
                    </section>
                ) : selectedCategory === "Search" ? (
                    <section className="news-section">
                        <h2>
                            {submittedQuery
                                ? `Search Results for "${submittedQuery}"`
                                : "Search Results"}
                        </h2>

                        <div className="news-grid">
                            {searchLoading ? (
                                <p>Searching news...</p>
                            ) : searchError ? (
                                <p>{searchError}</p>
                            ) : searchResults.length > 0 ? (
                                searchResults.map((news, index) => (
                                    <NewsCard
                                        key={news.url || index}
                                        news={news}
                                        onClick={handleArticleClick}
                                    />
                                ))
                            ) : (
                                <p>No news found for this search.</p>
                            )}
                        </div>
                    </section>
                ) : selectedCategory === "Home" ? (
                    <>
                        {loggedInUser ? (
                            <section className="news-section">
                                <div className="rec-header">
                                    <div>
                                        <h2>Recommended For You</h2>
                                        <p className="rec-subtitle">
                                            {profileSummary?.isColdStart
                                                ? "Click articles or search topics to personalize your feed (70% your interests · 30% explore)"
                                                : `Personalized mix: ${profileSummary?.interestShare ?? 70}% based on your interests & activity · ${profileSummary?.exploreShare ?? 30}% explore new topics`}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        className="interests-btn"
                                        onClick={() => loadRecommendations(authToken)}
                                        disabled={recLoading}
                                    >
                                        {recLoading ? "Updating..." : "Refresh Feed"}
                                    </button>
                                </div>

                                {profileSummary && !profileSummary.isColdStart && (
                                    <div className="profile-bar">
                                        {profileSummary.topCategories?.length > 0 && (
                                            <div className="profile-group">
                                                <strong>Learned Interests:</strong>
                                                {profileSummary.topCategories.slice(0, 4).map((cat) => (
                                                    <span key={cat.category} className="profile-chip">
                                                        {cat.label} ({cat.sharePercent}%)
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        {profileSummary.topKeywords?.length > 0 && (
                                            <div className="profile-group">
                                                <strong>Top Topics:</strong>
                                                {profileSummary.topKeywords.slice(0, 5).map((kw) => (
                                                    <span key={kw.keyword} className="profile-chip keyword">
                                                        #{kw.keyword}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="news-grid">
                                    {recLoading && recommendedNews.length === 0 ? (
                                        <p>Personalizing your news feed...</p>
                                    ) : recError ? (
                                        <div className="category-error">
                                            <p>{recError}</p>
                                            <button
                                                type="button"
                                                className="interests-btn"
                                                onClick={() => loadRecommendations(authToken)}
                                            >
                                                Retry
                                            </button>
                                        </div>
                                    ) : recommendedNews.length > 0 ? (
                                        recommendedNews.map((article, index) => (
                                            <NewsCard
                                                key={article.url || `rec-${index}`}
                                                news={article}
                                                onClick={handleArticleClick}
                                            />
                                        ))
                                    ) : (
                                        <p>No recommendations available right now.</p>
                                    )}
                                </div>
                            </section>
                        ) : (
                            <section className="guest-rec-banner">
                                <div>
                                    <h3>Want Personalized News Recommendations?</h3>
                                    <p>
                                        Login or create an account to get a smart news feed built from your
                                        searches and clicks to enhance your news experience.
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    className="login-submit guest-banner-btn"
                                    onClick={() => setShowLogin(true)}
                                >
                                    Login / Sign Up
                                </button>
                            </section>
                        )}

                        <section className="news-section">
                            <h2>Latest News</h2>
                            <div className="news-grid">
                                {renderCategoryGrid("Home", 6)}
                            </div>
                        </section>

                        {homeSections.map((section) => (
                            <section key={section} className="news-section">
                                <h2>
                                    {userInterests.length > 0
                                        ? `${section} (For You)`
                                        : section}
                                </h2>
                                <div className="news-grid">
                                    {renderCategoryGrid(section, 3)}
                                </div>
                            </section>
                        ))}
                    </>
                ) : (
                    <section className="news-section">
                        <h2>{selectedCategory}</h2>
                        <div className="news-grid">
                            {renderCategoryGrid(selectedCategory)}
                        </div>
                    </section>
                )}
            </main>

            {showLogin && (
                <LoginModal
                    onClose={() => setShowLogin(false)}
                    onSignup={() => {
                        setShowLogin(false);
                        setShowSignup(true);
                    }}
                    onLoginSuccess={handleLoginSuccess}
                    onForgotPassword={() => {
                        setShowLogin(false);
                        setShowForgotPassword(true);
                    }}
                />
            )}

            {showSignup && (
                <SignUpModal
                    onClose={() => setShowSignup(false)}
                    onLogin={() => {
                        setShowSignup(false);
                        setShowLogin(true);
                    }}
                />
            )}

            {showForgotPassword && (
                <ForgotPasswordModal
                    onClose={() => {
                        setShowForgotPassword(false);
                        setShowLogin(true);
                    }}
                />
            )}

            {showInterests && (
                <InterestSelection
                    initialInterests={userInterests}
                    onContinue={handleSaveInterests}
                    onClose={() => setShowInterests(false)}
                />
            )}
        </div>
    );
}

export default App;
