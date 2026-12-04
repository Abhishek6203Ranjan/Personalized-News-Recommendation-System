const mysql = require("mysql2");

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "Abhishek@7581",
    database: "news_recommendation"
});

function ensureAuthSchema() {
    // Allow email to be NULL for phone-only signups
    db.query("ALTER TABLE users MODIFY COLUMN email VARCHAR(150) NULL", (err) => {
        if (err) {
            console.warn("Schema check (modify email):", err.message);
        }
    });

    // Add phone column if it does not exist yet
    db.query(
        `SELECT COUNT(*) AS count
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'users'
           AND COLUMN_NAME = 'phone'`,
        (err, rows) => {
            if (err) {
                console.warn("Schema check (phone column):", err.message);
                return;
            }
            if (rows[0]?.count === 0) {
                db.query(
                    "ALTER TABLE users ADD COLUMN phone VARCHAR(20) NULL UNIQUE AFTER email",
                    (alterErr) => {
                        if (alterErr) {
                            console.warn("Failed to add phone column:", alterErr.message);
                        } else {
                            console.log("Added phone column to users table.");
                        }
                    }
                );
            }
        }
    );

    // Table for OTP and verified password reset tokens
    db.query(
        `CREATE TABLE IF NOT EXISTS password_resets (
            user_id INT PRIMARY KEY,
            otp_hash VARCHAR(64) NULL,
            otp_expires_at DATETIME NULL,
            attempts INT NOT NULL DEFAULT 0,
            reset_token_hash VARCHAR(64) NULL,
            reset_expires_at DATETIME NULL,
            last_sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT fk_password_resets_user
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        (err) => {
            if (err) {
                console.warn("Schema check (password_resets):", err.message);
            }
        }
    );

    // Table for logged-in user behavioral tracking (clicks, searches, read time)
    db.query(
        `CREATE TABLE IF NOT EXISTS user_interactions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            event_type VARCHAR(30) NOT NULL,
            category VARCHAR(50) NULL,
            query_text VARCHAR(255) NULL,
            article_title VARCHAR(500) NULL,
            article_url VARCHAR(700) NULL,
            source_name VARCHAR(120) NULL,
            weight DECIMAL(6,2) NOT NULL DEFAULT 1.00,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_user_interactions_user_time (user_id, created_at),
            CONSTRAINT fk_user_interactions_user
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`,
        (err) => {
            if (err) {
                console.warn("Schema check (user_interactions):", err.message);
            }
        }
    );
}

db.connect((err) => {
    if (err) {
        console.log("Database connection failed:", err.message);
        return;
    }

    console.log("MySQL connected successfully!");
    ensureAuthSchema();
});

module.exports = db;
