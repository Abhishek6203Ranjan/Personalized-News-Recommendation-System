const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcrypt");
const db = require("../config/db");
const { signToken, requireAuth } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/rateLimit");
const { sendOtpEmail, sendOtpSms } = require("../services/otpService");

const router = express.Router();
const dbPromise = db.promise();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many authentication attempts. Please try again in a few minutes.",
});

const otpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many OTP requests. Please wait before trying again.",
});

const OTP_EXPIRY_MINUTES = 10;
const RESET_TOKEN_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 30;

function parseInterests(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizePhone(value) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/[\s\-()]/g, "");
}

function isValidPhone(phone) {
  return /^\d{10}$/.test(phone);
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function safeEqualHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  return crypto.timingSafeEqual(Buffer.from(hexA, "hex"), Buffer.from(hexB, "hex"));
}

function maskEmail(email) {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone) {
  if (phone.length <= 4) return phone;
  return `${"*".repeat(phone.length - 4)}${phone.slice(-4)}`;
}

async function findUserByIdentifier(rawIdentifier) {
  const raw = typeof rawIdentifier === "string" ? rawIdentifier.trim() : "";
  if (!raw) return null;

  if (raw.includes("@")) {
    const email = normalizeEmail(raw);
    if (!isValidEmail(email)) return null;
    const [rows] = await dbPromise.query("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
    return rows[0] || null;
  }

  const phone = normalizePhone(raw);
  if (!isValidPhone(phone)) return null;
  const [rows] = await dbPromise.query("SELECT * FROM users WHERE phone = ? LIMIT 1", [phone]);
  return rows[0] || null;
}

router.post("/signup", authLimiter, async (req, res) => {
  const { name, email: rawEmail, phone: rawPhone, password } = req.body;
  const cleanName = typeof name === "string" ? name.trim() : "";
  const email = normalizeEmail(rawEmail);
  const phone = normalizePhone(rawPhone);

  if (!cleanName || !password) {
    return res.status(400).json({ message: "Name and password are required" });
  }

  if (!email && !phone) {
    return res.status(400).json({ message: "Please provide either an email or a phone number" });
  }

  if (email && !isValidEmail(email)) {
    return res.status(400).json({ message: "Please enter a valid email address" });
  }

  if (phone && !isValidPhone(phone)) {
    return res.status(400).json({
      message: "Please enter a valid 10-digit mobile number without country code",
    });
  }

  if (password.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }

  try {
    if (email) {
      const [existingEmail] = await dbPromise.query("SELECT id FROM users WHERE email = ? LIMIT 1", [email]);
      if (existingEmail.length > 0) {
        return res.status(409).json({ message: "Email already registered" });
      }
    }

    if (phone) {
      const [existingPhone] = await dbPromise.query("SELECT id FROM users WHERE phone = ? LIMIT 1", [phone]);
      if (existingPhone.length > 0) {
        return res.status(409).json({ message: "Phone number already registered" });
      }
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await dbPromise.query(
      "INSERT INTO users (name, email, phone, password) VALUES (?, ?, ?, ?)",
      [cleanName, email || null, phone || null, hashedPassword]
    );

    return res.status(201).json({
      message: "Account created successfully",
      userId: result.insertId,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      const msg = error.message.includes("phone")
        ? "Phone number already registered"
        : "Email already registered";
      return res.status(409).json({ message: msg });
    }
    console.error("Signup error:", error.message);
    return res.status(500).json({ message: "Database error" });
  }
});

router.post("/login", authLimiter, async (req, res) => {
  const { identifier, email, phone, password } = req.body;
  const loginId = (identifier || email || phone || "").trim();

  if (!loginId || !password) {
    return res.status(400).json({ message: "Email/phone and password are required" });
  }

  try {
    const user = await findUserByIdentifier(loginId);
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = signToken({ sub: user.id, name: user.name });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        interests: parseInterests(user.interests),
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({ message: "Database error" });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    const [rows] = await dbPromise.query(
      "SELECT id, name, email, phone, interests FROM users WHERE id = ? LIMIT 1",
      [req.auth.userId]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ message: "Account no longer exists" });
    }
    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        interests: parseInterests(user.interests),
      },
    });
  } catch (error) {
    console.error("Auth /me error:", error.message);
    return res.status(500).json({ message: "Database error" });
  }
});

router.post("/forgot-password", otpLimiter, async (req, res) => {
  const { identifier, email, phone } = req.body;
  const targetId = (identifier || email || phone || "").trim();

  if (!targetId) {
    return res.status(400).json({ message: "Email or phone number is required" });
  }

  try {
    const user = await findUserByIdentifier(targetId);
    if (!user) {
      const maskedGuess = targetId.includes("@")
        ? maskEmail(normalizeEmail(targetId))
        : maskPhone(normalizePhone(targetId));
      return res.status(200).json({
        message: "If an account exists for that email or mobile number, an OTP has been sent.",
        channel: targetId.includes("@") ? "email" : "phone",
        maskedTarget: maskedGuess,
      });
    }

    const [existingReset] = await dbPromise.query(
      "SELECT last_sent_at FROM password_resets WHERE user_id = ? LIMIT 1",
      [user.id]
    );
    if (existingReset.length > 0 && existingReset[0].last_sent_at) {
      const elapsedSec = (Date.now() - new Date(existingReset[0].last_sent_at).getTime()) / 1000;
      if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(RESEND_COOLDOWN_SECONDS - elapsedSec);
        return res.status(429).json({
          message: `Please wait ${waitSec}s before requesting another OTP`,
        });
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = sha256(otp);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
    const requestedViaPhone = !targetId.includes("@");

    let delivery;
    let masked;
    let channel;
    let message;

    if (requestedViaPhone && user.phone) {
      delivery = await sendOtpSms({ phone: user.phone, name: user.name, otp });
      masked = maskPhone(user.phone);
      channel = "phone";

      if (delivery.mode === "sms") {
        message = `OTP sent via SMS to ${masked}.`;
      } else if (user.email) {
        // If SMS gateway isn't configured yet, also deliver to recovery email if present
        const emailDelivery = await sendOtpEmail({ to: user.email, name: user.name, otp });
        const maskedMail = maskEmail(user.email);
        message =
          emailDelivery.mode === "smtp"
            ? `SMS gateway not configured; OTP sent to recovery email ${maskedMail} (and logged on server console).`
            : `OTP generated for ${masked}. Check backend terminal console.`;
      } else {
        message = `OTP generated for ${masked} (SMS demo mode — check backend terminal console or configure Fast2SMS/Twilio in .env).`;
      }
    } else if (user.email) {
      delivery = await sendOtpEmail({ to: user.email, name: user.name, otp });
      masked = maskEmail(user.email);
      channel = "email";
      message =
        delivery.mode === "smtp"
          ? `OTP sent to ${masked}. Check your email inbox (and Spam folder).`
          : `Demo mode (SMTP not configured): OTP generated for ${masked}. Check backend terminal for OTP / Ethereal link.`;
    } else {
      delivery = await sendOtpSms({ phone: user.phone, name: user.name, otp });
      masked = maskPhone(user.phone);
      channel = "phone";
      message =
        delivery.mode === "sms"
          ? `OTP sent via SMS to ${masked}.`
          : `OTP generated for ${masked}. Check backend terminal console.`;
    }

    const sentAt = new Date();
    await dbPromise.query(
      `INSERT INTO password_resets (user_id, otp_hash, otp_expires_at, attempts, reset_token_hash, reset_expires_at, last_sent_at)
       VALUES (?, ?, ?, 0, NULL, NULL, ?)
       ON DUPLICATE KEY UPDATE
         otp_hash = VALUES(otp_hash),
         otp_expires_at = VALUES(otp_expires_at),
         attempts = 0,
         reset_token_hash = NULL,
         reset_expires_at = NULL,
         last_sent_at = VALUES(last_sent_at)`,
      [user.id, otpHash, expiresAt, sentAt]
    );

    return res.status(200).json({
      message,
      channel,
      deliveryMode: delivery.mode,
      maskedTarget: masked,
    });
  } catch (error) {
    console.error("Forgot password OTP error:", error.message);
    return res.status(500).json({ message: error.message || "Unable to send OTP" });
  }
});

router.post("/verify-otp", otpLimiter, async (req, res) => {
  const { identifier, email, phone, otp } = req.body;
  const targetId = (identifier || email || phone || "").trim();
  const cleanOtp = typeof otp === "string" || typeof otp === "number" ? String(otp).trim() : "";

  if (!targetId || !/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({ message: "Valid identifier and 6-digit OTP are required" });
  }

  try {
    const user = await findUserByIdentifier(targetId);
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired OTP. Please request a new OTP." });
    }

    const [rows] = await dbPromise.query(
      "SELECT * FROM password_resets WHERE user_id = ? LIMIT 1",
      [user.id]
    );
    const resetRow = rows[0];

    if (!resetRow || !resetRow.otp_hash || !resetRow.otp_expires_at) {
      return res.status(400).json({ message: "No active OTP found. Please request a new OTP." });
    }

    if (new Date(resetRow.otp_expires_at) <= new Date()) {
      await dbPromise.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
      return res.status(400).json({ message: "OTP has expired. Please request a new OTP." });
    }

    if (resetRow.attempts >= MAX_OTP_ATTEMPTS) {
      await dbPromise.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
      return res.status(429).json({ message: "Too many invalid attempts. Please request a new OTP." });
    }

    const providedHash = sha256(cleanOtp);
    if (!safeEqualHex(providedHash, resetRow.otp_hash)) {
      const nextAttempts = resetRow.attempts + 1;
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        await dbPromise.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
        return res.status(429).json({ message: "Too many invalid attempts. Please request a new OTP." });
      }
      await dbPromise.query("UPDATE password_resets SET attempts = ? WHERE user_id = ?", [
        nextAttempts,
        user.id,
      ]);
      const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
      return res.status(400).json({
        message: `Invalid OTP. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHash = sha256(resetToken);
    const resetExpiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);

    await dbPromise.query(
      `UPDATE password_resets
       SET otp_hash = NULL,
           otp_expires_at = NULL,
           attempts = 0,
           reset_token_hash = ?,
           reset_expires_at = ?
       WHERE user_id = ?`,
      [resetTokenHash, resetExpiresAt, user.id]
    );

    return res.status(200).json({
      message: "OTP verified successfully. You can now set a new password.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify OTP error:", error.message);
    return res.status(500).json({ message: "Server error while verifying OTP" });
  }
});

router.post("/reset-password", authLimiter, async (req, res) => {
  const { identifier, email, phone, resetToken, newPassword } = req.body;
  const targetId = (identifier || email || phone || "").trim();

  if (!targetId || !newPassword) {
    return res.status(400).json({ message: "Account identifier and new password are required" });
  }

  if (!resetToken || typeof resetToken !== "string") {
    return res.status(401).json({ message: "OTP verification is required before resetting password" });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({ message: "Password must be at least 6 characters" });
  }

  try {
    const user = await findUserByIdentifier(targetId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const [rows] = await dbPromise.query(
      "SELECT reset_token_hash, reset_expires_at FROM password_resets WHERE user_id = ? LIMIT 1",
      [user.id]
    );
    const resetRow = rows[0];

    if (
      !resetRow ||
      !resetRow.reset_token_hash ||
      !resetRow.reset_expires_at ||
      new Date(resetRow.reset_expires_at) <= new Date()
    ) {
      return res.status(401).json({
        message: "Reset session expired or invalid. Please verify OTP again.",
      });
    }

    const providedTokenHash = sha256(resetToken);
    if (!safeEqualHex(providedTokenHash, resetRow.reset_token_hash)) {
      return res.status(401).json({
        message: "Invalid reset token. Please verify OTP again.",
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await dbPromise.query("UPDATE users SET password = ? WHERE id = ?", [hashedPassword, user.id]);
    await dbPromise.query("DELETE FROM password_resets WHERE user_id = ?", [user.id]);

    return res.status(200).json({ message: "Password reset successfully" });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({ message: "Server error" });
  }
});

router.put("/interests", requireAuth, async (req, res) => {
  const { interests } = req.body;
  const userId = req.auth.userId;

  if (!Array.isArray(interests)) {
    return res.status(400).json({ message: "interests array is required" });
  }

  const cleanedInterests = interests
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim());

  try {
    const [result] = await dbPromise.query(
      "UPDATE users SET interests = ? WHERE id = ?",
      [JSON.stringify(cleanedInterests), userId]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      message: "Interests updated successfully",
      interests: cleanedInterests,
    });
  } catch (err) {
    console.error("Update interests error:", err.message);
    return res.status(500).json({ message: "Database error" });
  }
});

module.exports = router;
