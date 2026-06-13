# Supabase Schema and Migrations Directory

I designed this folder to store the sequential PostgreSQL database migration scripts required to build, secure, and maintain the Connect database architecture. 

All SQL scripts must be executed in order. Executing them out of sequence will result in check constraint violations, missing table references, or invalid trigger registrations.

---

## Migration Index and Sequence

### [01_supabase_setup.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/01_supabase_setup.sql) — Core User Schema
* **Purpose**: Initializes the core database tables.
* **Scope**:
  * Creates the `profiles` table to store basic user metadata (email, display name, avatar URL).
  * Hooks into Supabase Auth by setting up a database trigger function (`public.handle_new_user`) that automatically duplicates newly registered auth records into the public `profiles` table.

### [02_supabase_v2_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/02_supabase_v2_migration.sql) — Connection Graph and Messaging
* **Purpose**: Extends the database to support multi-user relationships and private chat rooms.
* **Scope**:
  * Creates the `connections` table, mapping friendships with status flags (`pending`, `accepted`, `blocked`).
  * Creates `conversations` and `conversation_participants` tables to isolate 1-on-1 rooms.
  * Modifies the `messages` table schema to link directly to conversation IDs and support unread status indicators (sent, delivered, read).

### [03_supabase_v2_phase5.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/03_supabase_v2_phase5.sql) — Avatars Storage Bucket Setup
* **Purpose**: Provisions storage infrastructure for serving user avatar images.
* **Scope**: Creates the public 'avatars' storage bucket and sets up folder-level Row-Level Security (RLS) policies to allow users to upload, update, and delete their own profile images while allowing public reads.

### [04_supabase_v3_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/04_supabase_v3_migration.sql) — Group Channels and The Vault
* **Purpose**: Integrates group messaging and the secure cloud-storage Vault ecosystem.
* **Scope**:
  * Creates `groups` and `group_members` tables to support multi-user channels.
  * Creates `vaults`, `vault_files`, and `vault_permissions` tables, introducing role-based access control (Viewer, Contributor, Admin) for individual shared media folders.
  * Defines helper functions to cleanly resolve access levels and prevent circular policy evaluations.
  * Configures the private `'vault'` bucket with custom RLS rules on `storage.objects` table.

### [05_supabase_v4_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/05_supabase_v4_migration.sql) — Bring Your Own Storage (BYOS) & Storage Analytics
* **Purpose**: Supports decentralization of heavy media assets and adds storage efficiency tooling.
* **Scope**:
  * Creates the `storage_providers` table, storing S3-compatible credentials encrypted-at-rest.
  * Adds `file_hash` (SHA-256 for deduplication), `last_accessed_at` (for stale tracking), and `storage_provider_id` columns to the `vault_files` table.
  * Creates the materialized view `mv_storage_stats` to aggregate storage statistics by category, and normal views (`v_duplicate_files`, `v_stale_files`) to facilitate cleanup utilities.

### [06_supabase_v4_phase13_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/06_supabase_v4_phase13_migration.sql) — SFU Video Call History Tracking
* **Purpose**: Tracks room-level video communication sessions and participant connections.
* **Scope**:
  * Creates the `call_sessions` table (tracks room names, duration, type, status).
  * Creates `call_participants` table (tracks connection history, durations).
  * Implements query indexing for conversations, groups, participants, and RLS rules for call logs access.

### [07_supabase_v4_security_hardening_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/07_supabase_v4_security_hardening_patch.sql) — Database Privilege Hardening
* **Purpose**: Resolves security warnings flagged during database linters audits.
* **Scope**:
  * Revokes generic execution permissions on definer trigger functions from anonymous users.
  * Enforces explicit search paths (`SET search_path = public`) on all trigger functions to prevent schema search path hijacking.
  * Revokes public direct HTTP select rights on the `mv_storage_stats` materialized view to prevent data leaks.

### [08_supabase_v4_views_security_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/08_supabase_v4_views_security_patch.sql) — View Definer Hardening
* **Purpose**: Hardens relational views against Row-Level Security (RLS) bypasses.
* **Scope**: Recreates storage cleaning helper views (`v_duplicate_files`, `v_stale_files`) explicitly declaring `WITH (security_invoker = true)` to guarantee that database queries respect the active user's RLS constraints.

### [09_supabase_v5_phase15_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/09_supabase_v5_phase15_migration.sql) — P2P File Messaging Support
* **Purpose**: Extends message verification structures for direct client sharing.
* **Scope**: Drops the legacy check constraint on the `messages.type` column and adds support for the new `p2p-file` type. This enables WebRTC Data Channel transfers to record message receipts without routing file blobs through cloud storage buckets.

---

## Safety and Best Practices for Contributors

To preserve security in public deployments:
1. **Never commit secrets**: Database credentials, service-role keys, and encryption master keys must reside only in the local `.env.local` or environment configurations.
2. **Lock search paths**: When writing any custom SQL function or trigger, always lock the execution context by appending `SET search_path = public`.
3. **Define view security invokers**: Always declare `WITH (security_invoker = true)` when creating views that query underlying tables protected by RLS.
