import { useState } from "react";

function NewsCard({ news, onClick }) {
    const imageUrl = news.image || news.urlToImage;
    const [imgFailed, setImgFailed] = useState(false);

    const sourceName =
        typeof news.source === "object"
            ? news.source?.name || "Newsly"
            : news.source || "Newsly";

    return (
        <article className="news-card" onClick={() => onClick(news)}>
            <div className="news-image-wrap">
                {imageUrl && !imgFailed ? (
                    <img
                        className="news-image"
                        src={imageUrl}
                        alt={news.title || "News"}
                        loading="lazy"
                        onError={() => setImgFailed(true)}
                    />
                ) : (
                    <div className="news-image-placeholder">
                        <span className="placeholder-source">{sourceName}</span>
                        <span className="placeholder-sub">News Briefing</span>
                    </div>
                )}

                <span className="news-category-badge">
                    {news.category || "News"}
                </span>
            </div>

            <div className="news-content">
                {news.recommendationReason && (
                    <div
                        className={`rec-badge ${
                            news.recommendationType === "explore"
                                ? "explore"
                                : "interest"
                        }`}
                    >
                        {news.recommendationType === "explore"
                            ? `Explore · ${news.category}`
                            : news.recommendationReason}
                    </div>
                )}

                <h3 className="news-card-title">
                    {news.title || "Untitled News"}
                </h3>

                <p className="news-card-desc">
                    {news.description || "Tap to view key highlights and full coverage."}
                </p>

                <div className="news-card-footer">
                    <div className="news-meta">
                        <span className="news-source">{sourceName}</span>
                        <span className="news-date-dot">•</span>
                        <span className="news-date">
                            {news.date || news.publishedAt || "Today"}
                        </span>
                    </div>
                    <span className="news-read-cue">Highlights →</span>
                </div>
            </div>
        </article>
    );
}

export default NewsCard;
