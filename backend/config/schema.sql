CREATE DATABASE IF NOT EXISTS news_recommendation;
USE news_recommendation;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NULL UNIQUE,
  phone VARCHAR(20) NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  interests TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS password_resets (
  user_id INT PRIMARY KEY,
  otp_hash VARCHAR(64) NULL,
  otp_expires_at DATETIME NULL,
  attempts INT NOT NULL DEFAULT 0,
  reset_token_hash VARCHAR(64) NULL,
  reset_expires_at DATETIME NULL,
  last_sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_password_resets_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS user_interactions (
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
);
