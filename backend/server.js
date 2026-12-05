require("dotenv").config();

const express = require("express");
const cors = require("cors");
const db = require("./config/db");
const authRoutes = require("./routes/auth");
const newsRoutes = require("./routes/news");
const recommendationRoutes = require("./routes/recommendations");

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(
    cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.includes("*") || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(new Error("Not allowed by CORS"));
        },
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    })
);
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/news", newsRoutes);
app.use("/api/recommendations", recommendationRoutes);

db.initDatabase();

app.get("/", (req, res) => {
    res.send("Personalized News Backend is running!");
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        console.log(`Email OTP mode: Real SMTP configured (${process.env.SMTP_USER})`);
    } else {
        console.log("Email OTP mode: Ethereal test mode (uncomment SMTP_USER & SMTP_PASS in backend/.env to send real emails)");
    }
    if (process.env.FAST2SMS_API_KEY) {
        console.log("SMS OTP mode: Real SMS configured (Fast2SMS)");
    } else if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
        console.log("SMS OTP mode: Real SMS configured (Twilio)");
    } else {
        console.log("SMS OTP mode: Console demo mode (add FAST2SMS_API_KEY or TWILIO_* in backend/.env for real mobile SMS)");
    }
});

