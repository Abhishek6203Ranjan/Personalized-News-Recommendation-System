import { useState, useEffect } from "react";
import { API_BASE } from "../config";

function ForgotPasswordModal({ onClose }) {
    const [step, setStep] = useState("request"); // "request" | "verify" | "reset" | "done"
    const [recoveryMode, setRecoveryMode] = useState("email"); // "email" | "phone"
    const [email, setEmail] = useState("");
    const [phone, setPhone] = useState("");
    const [otp, setOtp] = useState("");
    const [resetToken, setResetToken] = useState("");
    const [maskedTarget, setMaskedTarget] = useState("");
    const [newPassword, setNewPassword] = useState("");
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

    const activeIdentifier =
        recoveryMode === "email" ? email.trim() : phone.trim();

    const handleModeChange = (mode) => {
        setRecoveryMode(mode);
        setMessage("");
        setIsSuccess(false);
    };

    const handleSendOtp = async (e) => {
        if (e) e.preventDefault();
        setMessage("");
        setIsSuccess(false);

        if (recoveryMode === "email") {
            if (!activeIdentifier || !activeIdentifier.includes("@")) {
                setMessage("Please enter a valid registered email");
                return;
            }
        } else {
            if (!/^\d{10}$/.test(activeIdentifier)) {
                setMessage("Please enter a valid 10-digit mobile number without country code");
                return;
            }
        }

        setLoading(true);
        try {
            const response = await fetch(
                `${API_BASE}/api/auth/forgot-password`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ identifier: activeIdentifier })
                }
            );

            const data = await response.json();

            if (response.ok) {
                setMaskedTarget(data.maskedTarget || activeIdentifier);
                setIsSuccess(true);
                setMessage(data.message);
                setOtp("");
                setStep("verify");
            } else {
                setMessage(data.message || "Unable to send OTP");
            }
        } catch (error) {
            setMessage("Unable to connect to server");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        setMessage("");
        setIsSuccess(false);

        const cleanOtp = otp.trim();
        if (!/^\d{6}$/.test(cleanOtp)) {
            setMessage("Please enter the 6-digit OTP");
            return;
        }

        setLoading(true);
        try {
            const response = await fetch(
                `${API_BASE}/api/auth/verify-otp`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        identifier: activeIdentifier,
                        otp: cleanOtp
                    })
                }
            );

            const data = await response.json();

            if (response.ok && data.resetToken) {
                setResetToken(data.resetToken);
                setIsSuccess(true);
                setMessage(data.message || "OTP verified! Set your new password.");
                setStep("reset");
            } else {
                setMessage(data.message || "Invalid OTP");
            }
        } catch (error) {
            setMessage("Unable to connect to server");
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e) => {
        e.preventDefault();
        setMessage("");
        setIsSuccess(false);

        if (!newPassword || !confirmPassword) {
            setMessage("Please fill both password fields");
            return;
        }

        if (newPassword.length < 6) {
            setMessage("Password must be at least 6 characters");
            return;
        }

        if (newPassword !== confirmPassword) {
            setMessage("Passwords do not match");
            return;
        }

        setLoading(true);
        try {
            const response = await fetch(
                `${API_BASE}/api/auth/reset-password`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        identifier: activeIdentifier,
                        resetToken,
                        newPassword
                    })
                }
            );

            const data = await response.json();

            if (response.ok) {
                setIsSuccess(true);
                setMessage("Password reset successfully! You can now log in.");
                setStep("done");
            } else {
                setMessage(data.message || "Unable to reset password");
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
                aria-labelledby="forgot-modal-title"
            >
                <button
                    type="button"
                    className="close-btn"
                    aria-label="Close"
                    onClick={onClose}
                >
                    ×
                </button>

                <h2 id="forgot-modal-title">Forgot Password?</h2>

                <p className="login-subtitle">
                    {step === "request" &&
                        "Choose email or 10-digit mobile number to receive an OTP"}
                    {step === "verify" &&
                        `Enter the 6-digit OTP sent to ${maskedTarget}`}
                    {step === "reset" && "Create a strong new password"}
                    {step === "done" && "Your password has been updated"}
                </p>

                {step === "request" && (
                    <>
                        <div className="auth-tabs">
                            <button
                                type="button"
                                className={`auth-tab ${recoveryMode === "email" ? "active" : ""}`}
                                onClick={() => handleModeChange("email")}
                            >
                                Email
                            </button>
                            <button
                                type="button"
                                className={`auth-tab ${recoveryMode === "phone" ? "active" : ""}`}
                                onClick={() => handleModeChange("phone")}
                            >
                                Mobile Number
                            </button>
                        </div>

                        <form onSubmit={handleSendOtp}>
                            {recoveryMode === "email" ? (
                                <input
                                    type="email"
                                    placeholder="Enter registered email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            ) : (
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
                            )}

                            <button
                                type="submit"
                                className="login-submit"
                                disabled={loading}
                            >
                                {loading ? "Sending OTP..." : "Send OTP"}
                            </button>
                        </form>
                    </>
                )}

                {step === "verify" && (
                    <form onSubmit={handleVerifyOtp}>
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="Enter 6-digit OTP"
                            value={otp}
                            onChange={(e) =>
                                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                            }
                        />

                        <button
                            type="submit"
                            className="login-submit"
                            disabled={loading}
                        >
                            {loading ? "Verifying..." : "Verify OTP"}
                        </button>

                        <div className="auth-secondary-actions">
                            <button
                                type="button"
                                className="forgot-password"
                                disabled={loading}
                                onClick={handleSendOtp}
                            >
                                Resend OTP
                            </button>
                            <button
                                type="button"
                                className="forgot-password"
                                disabled={loading}
                                onClick={() => {
                                    setStep("request");
                                    setMessage("");
                                    setIsSuccess(false);
                                }}
                            >
                                Change Email / Mobile
                            </button>
                        </div>
                    </form>
                )}

                {step === "reset" && (
                    <form onSubmit={handleResetPassword}>
                        <input
                            type="password"
                            placeholder="Enter new password (min 6 chars)"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                        />

                        <input
                            type="password"
                            placeholder="Confirm new password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                        />

                        <button
                            type="submit"
                            className="login-submit"
                            disabled={loading}
                        >
                            {loading ? "Resetting..." : "Reset Password"}
                        </button>
                    </form>
                )}

                {message && (
                    <p className={`signup-message ${isSuccess ? "success" : ""}`}>
                        {message}
                    </p>
                )}

                <button type="button" className="maybe-later" onClick={onClose}>
                    Back to Login
                </button>
            </div>
        </div>
    );
}

export default ForgotPasswordModal;
