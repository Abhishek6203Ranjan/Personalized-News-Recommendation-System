import { useState } from "react";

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
        <div className="login-overlay">
            <div className="login-modal interest-modal">
                {onClose && (
                    <button className="close-btn" onClick={onClose}>
                        ×
                    </button>
                )}

                <h2>Select Your Interests</h2>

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