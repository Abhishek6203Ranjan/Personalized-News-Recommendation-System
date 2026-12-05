import { useState, useEffect } from "react";
import { API_BASE } from "../config";

function LoginModal({ onClose, onSignup, onLoginSuccess, onForgotPassword }) {
    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const handleLogin = async (e) => {
        e.preventDefault();
        setMessage("");

        const cleanId = identifier.trim();
        if (!cleanId || !password) {
            setMessage("Please enter your email or 10-digit mobile number and password");
            return;
        }

        if (!cleanId.includes("@") && !/^\d{10}$/.test(cleanId)) {
            setMessage("Enter a valid email or 10-digit mobile number (without country code)");
            return;
        }

        setLoading(true);
        try {
            const response = await fetch(`${API_BASE}/api/auth/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    identifier: cleanId,
                    password
                })
            });

            const data = await response.json();

            if (response.ok && data.token && data.user) {
                setMessage("Login successful!");
                localStorage.setItem("loggedInUser", JSON.stringify(data.user));
                localStorage.setItem("authToken", data.token);
                onLoginSuccess(data.user, data.token);
            } else {
                setMessage(data.message || "Invalid credentials");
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
                aria-labelledby="login-modal-title"
            >
                <button
                    type="button"
                    className="close-btn"
                    aria-label="Close"
                    onClick={onClose}
                >
                    ×
                </button>

                <h2 id="login-modal-title">Login to Newsly</h2>

                <p className="login-subtitle">
                    Login with your email or 10-digit mobile number
                </p>

                <form onSubmit={handleLogin}>
                    <input
                        type="text"
                        placeholder="Email or 10-digit mobile number"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                    />

                    <input
                        type="password"
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />

                    <button
                        type="submit"
                        className="login-submit"
                        disabled={loading}
                    >
                        {loading ? "Logging in..." : "Login"}
                    </button>
                </form>

                <button
                    type="button"
                    className="forgot-password"
                    onClick={onForgotPassword}
                >
                    Forgot Password?
                </button>

                {message && <p className="signup-message">{message}</p>}

                <p className="signup-text">
                    Don't have an account?{" "}
                    <span onClick={onSignup}>Sign Up</span>
                </p>

                <button type="button" className="maybe-later" onClick={onClose}>
                    Maybe Later
                </button>
            </div>
        </div>
    );
}

export default LoginModal;
