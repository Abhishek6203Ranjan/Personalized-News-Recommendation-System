const mysql = require("mysql2");

const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "news_recommendation",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
};

const db = mysql.createPool(dbConfig);
const dbPromise = db.promise();

async function ensureColumn(tableName, columnName, alterSql) {
  const [rows] = await dbPromise.query(
    `SELECT COUNT(*) AS count
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );

  if (rows[0]?.count === 0) {
    await dbPromise.query(alterSql);
    console.log(`Added ${columnName} column to ${tableName} table.`);
  }
}

async function ensureAuthSchema() {
  // Ensure base users table exists on fresh setups
  await dbPromise.query(
    `CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(150) NULL UNIQUE,
      phone VARCHAR(20) NULL UNIQUE,
      password VARCHAR(255) NOT NULL,
      interests TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`
  );

  // Allow email to be NULL for phone-only signups on older schemas
  await dbPromise.query("ALTER TABLE users MODIFY COLUMN email VARCHAR(150) NULL");

  await ensureColumn(
    "users",
    "phone",
    "ALTER TABLE users ADD COLUMN phone VARCHAR(20) NULL UNIQUE AFTER email"
  );

  await ensureColumn(
    "users",
    "interests",
    "ALTER TABLE users ADD COLUMN interests TEXT NULL AFTER password"
  );

  // Table for OTP and verified password reset tokens
  await dbPromise.query(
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
    )`
  );

  // Table for logged-in user behavioral tracking (clicks, searches, read time)
  await dbPromise.query(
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
    )`
  );
}

async function initDatabase() {
  try {
    const conn = await dbPromise.getConnection();
    conn.release();
    console.log("MySQL pool connected successfully!");
    await ensureAuthSchema();
    console.log("Database schema verified.");
  } catch (err) {
    console.error("Database initialization failed:", err.message);
  }
}

module.exports = db;
module.exports.initDatabase = initDatabase;
module.exports.ensureAuthSchema = ensureAuthSchema;
