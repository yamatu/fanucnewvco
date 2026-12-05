SET @column_exists = (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contact_messages' AND COLUMN_NAME = 'idempotency_key');
SET @column_sql = IF(@column_exists = 0, 'ALTER TABLE contact_messages ADD COLUMN idempotency_key VARCHAR(64) NULL', 'SELECT 1');
PREPARE column_statement FROM @column_sql;
EXECUTE column_statement;
DEALLOCATE PREPARE column_statement;

SET @index_exists = (SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contact_messages' AND INDEX_NAME = 'idx_contact_messages_idempotency_key');
SET @index_sql = IF(@index_exists = 0, 'CREATE UNIQUE INDEX idx_contact_messages_idempotency_key ON contact_messages (idempotency_key)', 'SELECT 1');
PREPARE index_statement FROM @index_sql;
EXECUTE index_statement;
DEALLOCATE PREPARE index_statement;
