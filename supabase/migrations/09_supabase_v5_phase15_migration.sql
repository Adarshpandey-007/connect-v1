-- Migration: Connect V4 Phase 15 (Altering messages_type_check check constraint)
-- File: supabase_v5_phase15_migration.sql
-- Reversible: YES

-- =============================================================
-- UP: Expand allowed values for messages.type
-- =============================================================
ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_type_check;
ALTER TABLE messages ADD CONSTRAINT messages_type_check CHECK (type IN ('text', 'image', 'audio', 'file', 'p2p-file'));

-- =============================================================
-- DOWN: Revert messages.type allowed values back to default
-- =============================================================
-- WARNING: Any messages with type 'file' or 'p2p-file' must be updated/deleted
-- before running the rollback to prevent check constraint violations.
--
-- UPDATE messages SET type = 'text' WHERE type IN ('file', 'p2p-file');
-- ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_type_check;
-- ALTER TABLE messages ADD CONSTRAINT messages_type_check CHECK (type IN ('text', 'image', 'audio'));
