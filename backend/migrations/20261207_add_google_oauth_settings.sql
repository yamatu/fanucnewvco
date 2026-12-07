-- Google sign-in (OAuth 2.0 web client) settings edited from
-- Admin -> Google Sign-in. Single row (id = 1); the client secret is stored
-- encrypted (utils.EncryptSecret). Idempotent.

CREATE TABLE IF NOT EXISTS google_o_auth_settings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  enabled TINYINT(1) DEFAULT 0,
  client_id VARCHAR(255) DEFAULT '',
  client_secret_enc TEXT NULL,
  redirect_url VARCHAR(512) DEFAULT '',
  created_at DATETIME(3) NULL,
  updated_at DATETIME(3) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
