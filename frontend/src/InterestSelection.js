import { useState, useEffect } from "react";

const AVAILABLE_INTERESTS = [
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

function InterestSelection({ initialInterests = [], onContinue, onClose }) {
    const [selected, setSelected] = useState(initialInterests);
    const [message, setMessage] = useState("");

    useEffect(() => {
        if (!onClose) return undefined;
        const onKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const toggleInterest = (interest) => {
        setMessage("");
        setSelected((prev) =>
            prev.includes(interest)
                ? prev.filter((item) => item !== interest)
                : [...prev, interest]
        );
    };

    const handleContinue = () => {
        if (selected.length === 0) {
            setMessage("Please select at least one topic");
            return;
        }
        onContinue(selected);
    };

    return (
        <div
            className="login-overlay"
            onClick={(e) => {
                if (onClose && e.target === e.currentTarget) onClose();
            }}
        >
            <div
                className="login-modal interest-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="interest-modal-title"
            >
                {onClose && (
                    <button
                        type="button"
                        className="close-btn"
                        aria-label="Close"
                        onClick={onClose}
                    >
                        ×
                    </button>
                )}

                <h2 id="interest-modal-title">Select Your Interests</h2>

                <p className="login-subtitle">
                    Choose topics you want to see more of
                </p>

                <div className="interest-options">
                    {AVAILABLE_INTERESTS.map((interest) => {
                        const isSelected = selected.includes(interest);
                        return (
                            <button
                                key={interest}
                                type="button"
                                aria-pressed={isSelected}
                                className={`interest-option ${isSelected ? "selected" : ""}`}
                                onClick={() => toggleInterest(interest)}
                            >
                                {interest}
                            </button>
                        );
                    })}
                </div>

                {message && <p className="signup-message">{message}</p>}

                <button
                    type="button"
                    className="login-submit"
                    onClick={handleContinue}
                >
                    Continue
                </button>

                {onClose && (
                    <button
                        type="button"
                        className="maybe-later"
                        onClick={onClose}
                    >
                        Maybe Later
                    </button>
                )}
            </div>
        </div>
    );
}

export default InterestSelection;
