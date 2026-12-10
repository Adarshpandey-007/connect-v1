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

### [03_fix_delete_policy.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/03_fix_delete_policy.sql) — Message Deletion RLS Fix
* **Purpose**: Secures message deletion logic.
* **Scope**: Configures Row-Level Security (RLS) to restrict message deletion strictly to the participants of the conversation.

### [04_supabase_v2_phase5.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/04_supabase_v2_phase5.sql) — Avatars Storage Bucket Setup
* **Purpose**: Provisions storage infrastructure for serving user avatar images.
* **Scope**: Creates the public 'avatars' storage bucket and sets up folder-level Row-Level Security (RLS) policies to allow users to upload, update, and delete their own profile images while allowing public reads.

### [05_supabase_v3_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/05_supabase_v3_migration.sql) — Group Channels and Vault Metadata
* **Purpose**: Implements schema structures for group threads and security files container.
* **Scope**: Creates `groups`, `group_members`, `group_messages`, `vaults`, `vault_files`, and `vault_permissions` tables, introducing basic schemas and security flags.

### [06_phase9_patch_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/06_phase9_patch_migration.sql) — Group Info & Invite System Migration
* **Purpose**: Extends group structures to support optional descriptions and pending invitations.
* **Scope**: Adds `description` to `groups` and `status` to `group_members`, and creates check functions (`is_group_member` and `has_pending_invite`).

### [07_phase10_vault_tables.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/07_phase10_vault_tables.sql) — Vault Folder & Permissions
* **Purpose**: Establishes sharing containers for folders and files.
* **Scope**: Creates metadata schemas for cloud storage files and folder permission mappings with Viewer, Contributor, and Admin roles.

### [08_phase10_vault_storage.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/08_phase10_vault_storage.sql) — Vault Storage Bucket Configuration
* **Purpose**: Registers a private 'vault' storage bucket.
* **Scope**: Configures RLS policies on `storage.objects` for folder ownership validation before assets are uploaded or downloaded.

### [09_patch_shared_vaults.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/09_patch_shared_vaults.sql) — Shared Vaults Access
* **Purpose**: Fixes access paths to shared vaults.
* **Scope**: Introduces the `has_vault_permission` verification helper and incorporates it in the vaults SELECT policy.

### [10_patch_vault_files_rls.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/10_patch_vault_files_rls.sql) — Vault Files Permissions
* **Purpose**: Resolves security gaps in shared vault directories.
* **Scope**: Introduces the `has_vault_access_level` helper to check contributor and admin rights for insertion and deletion of files.

### [11_fix_groups_rls.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/11_fix_groups_rls.sql) — Group RLS Loop Remediation
* **Purpose**: Fixes recursive execution limits on group tables.
* **Scope**: Restructures the `is_group_member` helper function to execute as a SECURITY DEFINER routine, bypassing policy checks.

### [12_fix_group_members_update.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/12_fix_group_members_update.sql) — Group Membership Updates
* **Purpose**: Standardizes roles modifications and leave policies.
* **Scope**: Creates permissions for users to accept invites and leave groups, and for admins to manage membership.

### [13_fix_vault_recursion.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/13_fix_vault_recursion.sql) — Vault circular references RLS resolution
* **Purpose**: Fixes circular query evaluation routes on vaults tables.
* **Scope**: Re-writes the SELECT, INSERT, and DELETE policies for vaults, vault_files, and vault_permissions using decoupled SECURITY DEFINER helpers.

### [14_supabase_v4_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/14_supabase_v4_migration.sql) — BYOS Storage & Storage Analytics
* **Purpose**: Integrates decentralized storage provider details.
* **Scope**:
  * Creates `storage_providers` table storing custom S3 configurations encrypted-at-rest.
  * Adds audit logs, file deduplication hashes, and active provider lookup indexes.
  * Registers materialized view `mv_storage_stats` for real-time dashboard analytics.

### [15_supabase_v4_phase13_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/15_supabase_v4_phase13_migration.sql) — SFU Video Call History Tracking
* **Purpose**: Implements call logs tracking.
* **Scope**: Creates `call_sessions` and `call_participants` tracking room names, status, active users, and call durations.

### [16_supabase_v4_security_hardening_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/16_supabase_v4_security_hardening_patch.sql) — Database Privilege Hardening
* **Purpose**: Resolves security advisor warnings.
* **Scope**: Locks function scopes using `SET search_path = public` and revokes execution privileges from PUBLIC on helper routines to block RPC hijacking.

### [17_supabase_v4_views_security_patch.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/17_supabase_v4_views_security_patch.sql) — View Definer Hardening
* **Purpose**: Protects views from RLS bypass.
* **Scope**: Re-declares deduplication and stale views `WITH (security_invoker = true)`.

### [18_supabase_v5_phase15_migration.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/18_supabase_v5_phase15_migration.sql) — P2P File Messaging Support
* **Purpose**: Support direct client-to-client transfers.
* **Scope**: Replaces legacy messages type check constraint to accept `p2p-file` and `file` types.

### [19_admin_dashboard_setup.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/19_admin_dashboard_setup.sql) — Admin Dashboard Infrastructure (Phase 16)
* **Purpose**: Adds admin authentication roles and platform visitor analytics.
* **Scope**:
  * Adds `role` column to `profiles` checking for `user` or `admin`. Promotes the oldest user if no admin exists.
  * Creates `visitor_logs` table tracking IP addresses, paths, referrers, and user agents with dedicated indexing.
  * Configures Row-Level Security (RLS) to restrict visitor log access solely to authenticated platform admins.
  * Registers a SECURITY DEFINER helper function `public.is_platform_admin()` with restricted execution path locks.

### [20_fix_dm_conversation_creation.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/20_fix_dm_conversation_creation.sql) — DM Conversation Creation RPC Fix
* **Purpose**: Fixes 403 Forbidden errors when creating 1-on-1 DM rooms under hardened `conversation_participants` RLS (`auth.uid() = user_id`).
* **Scope**:
  * Registers `public.is_conversation_participant(uuid)` (`SECURITY DEFINER`, `search_path = public`) and updates the `conversation_participants` SELECT policy to avoid recursive lookups.
  * Registers `public.get_or_create_dm_conversation(uuid)` (`SECURITY DEFINER`, `search_path = public`) to verify an accepted connection and atomically return or provision the DM room and both participant rows.

### [21_vault_three_tier_architecture.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/21_vault_three_tier_architecture.sql) — 3-Tier Vault Architecture & Zero-Trust Access Hardening
* **Purpose**: Replaces personal-vault sharing (`vault_permissions`) with private `personal`, mutual 1-on-1 `dm`, and `group` shared vaults, fixes connection deletion/blocking RLS, and hardens storage object access.
* **Scope**:
  * Deduplicates legacy `personal` and `group` vaults safely, adds `vaults.conversation_id`, expands `type` to `('personal', 'dm', 'group')` with partial unique indexes, and tracks `vault_files.source_file_id`.
  * Adds `SECURITY DEFINER` helpers (`public.is_dm_member_active`, `public.can_read_vault`, `public.can_upload_vault`, `public.can_delete_vault_file`, `public.safe_parse_uuid`) and atomic RPCs (`public.get_or_create_dm_vault`, `public.get_or_create_group_vault`) with `SET search_path = public`.
  * Enables `DELETE` and bidirectional `UPDATE` RLS on `public.connections`, attributes `mv_storage_stats` by `uploaded_by`, hardens `touch_vault_file`, and safely removes legacy `vault_permissions`.

### [22_realtime_calls_notifications_hardening.sql](file:///c:/Users/HP/Desktop/connect/supabase/migrations/22_realtime_calls_notifications_hardening.sql) — Global Calls, Realtime Notifications & Security Hardening
* **Purpose**: Enables app-wide incoming call alerting, unified Realtime notification feeds, secure group/referral invite links, call history fallback, and P0 role/policy locks.
* **Scope**:
  * Creates `public.call_invitations` and `public.notifications` tables with RLS and Supabase Realtime triggers for DM/group messages, friend requests, group invites, and missed calls, plus `create_call_invite`, `respond_call_invite`, and `mark_notifications_read` RPCs (`SET search_path = public`).
  * Expands `call_sessions` SELECT RLS to active DM and accepted group participants for local & webhook call history.
  * Adds `groups.invite_code` + `accept_group_invite_link(uuid, uuid)`, `connect_by_username(text)`, and username metadata persistence in `handle_new_user()`.
  * Protects `profiles.role` (`trg_protect_profile_role`) and `group_members.role` (`trg_protect_group_member_role`), tightens `gm_insert` & `audit_logs_insert_own`, and adds `UPDATE`/`DELETE` moderation policies on `group_messages`.

---


## Safety and Best Practices for Contributors

To preserve security in public deployments:
1. **Never commit secrets**: Database credentials, service-role keys, and encryption master keys must reside only in the local `.env.local` or environment configurations.
2. **Lock search paths**: When writing any custom SQL function or trigger, always lock the execution context by appending `SET search_path = public`.
3. **Define view security invokers**: Always declare `WITH (security_invoker = true)` when creating views that query underlying tables protected by RLS.
