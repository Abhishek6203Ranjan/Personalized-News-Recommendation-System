import { useState, useEffect } from "react";
import { API_BASE } from "../config";

function SignUpModal({ onClose, onLogin }) {
    const [signupMode, setSignupMode] = useState("email"); // "email" | "phone"
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [message, setMessage] = useState("");
    const [isSuccess, setIsSuccess] = useState(false);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const handleModeChange = (mode) => {
        setSignupMode(mode);
        setMessage("");
        setIsSuccess(false);
    };

    const handleSignup = async (e) => {
        e.preventDefault();
        setMessage("");
        setIsSuccess(false);

        const cleanName = name.trim();
        const cleanEmail = email.trim();
        const cleanPhone = phone.trim();

        if (!cleanName || !password || !confirmPassword) {
            setMessage("Please fill all required fields");
            return;
        }

        if (signupMode === "email" && !cleanEmail) {
            setMessage("Please enter your email address");
            return;
        }

        if (signupMode === "phone") {
            if (!cleanPhone) {
                setMessage("Please enter your 10-digit mobile number");
                return;
            }
            if (!/^\d{10}$/.test(cleanPhone)) {
                setMessage("Mobile number must be exactly 10 digits without country code");
                return;
            }
        }

        if (password.length < 6) {
            setMessage("Password must be at least 6 characters");
            return;
        }

        if (password !== confirmPassword) {
            setMessage("Passwords do not match");
            return;
        }

        setLoading(true);
        try {
            const payload =
                signupMode === "email"
                    ? { name: cleanName, email: cleanEmail, password }
                    : {
                          name: cleanName,
                          phone: cleanPhone,
                          ...(cleanEmail ? { email: cleanEmail } : {}),
                          password
                      };

            const response = await fetch(`${API_BASE}/api/auth/signup`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json();

            if (response.ok) {
                setIsSuccess(true);
                setMessage("Account created successfully! You can now log in.");
            } else {
                setMessage(data.message || "Unable to create account");
            }
        } catch (error) {
            setMessage("Unable to connect to server");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className="login-overlay"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div
                className="login-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="signup-modal-title"
            >
                <button
                    type="button"
                    className="close-btn"
                    aria-label="Close"
                    onClick={onClose}
                >
                    ×
                </button>

                <h2 id="signup-modal-title">Create Your Account</h2>

                <p className="login-subtitle">
                    Sign up using your email or phone number
                </p>

                <div className="auth-tabs">
                    <button
                        type="button"
                        className={`auth-tab ${signupMode === "email" ? "active" : ""}`}
                        onClick={() => handleModeChange("email")}
                    >
                        Email
                    </button>
                    <button
                        type="button"
                        className={`auth-tab ${signupMode === "phone" ? "active" : ""}`}
                        onClick={() => handleModeChange("phone")}
                    >
                        Phone Number
                    </button>
                </div>

                <form onSubmit={handleSignup}>
                    <input
                        type="text"
                        placeholder="Enter your name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />

                    {signupMode === "email" ? (
                        <input
                            type="email"
                            placeholder="Enter your email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    ) : (
                        <>
                            <input
                                type="tel"
                                inputMode="numeric"
                                maxLength={10}
                                placeholder="Enter 10-digit mobile number (without +91)"
                                value={phone}
                                onChange={(e) =>
                                    setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                                }
                            />
                            <input
                                type="email"
                                placeholder="Recovery email (optional, for OTP reset)"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </>
                    )}

                    <input
                        type="password"
                        placeholder="Create a password (min 6 chars)"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />

                    <input
                        type="password"
                        placeholder="Confirm password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                    />

                    <button
                        type="submit"
                        className="login-submit"
                        disabled={loading}
                    >
                        {loading ? "Creating Account..." : "Sign Up"}
                    </button>
                </form>

                {message && (
                    <p className={`signup-message ${isSuccess ? "success" : ""}`}>
                        {message}
                    </p>
                )}

                <p className="signup-text">
                    Already have an account?{" "}
                    <span onClick={onLogin}>Login</span>
                </p>

                <button type="button" className="maybe-later" onClick={onClose}>
                    Maybe Later
                </button>
            </div>
        </div>
    );
}

export default SignUpModal;
