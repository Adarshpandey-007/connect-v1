-- Migration: Connect V5 Message Types Check Constraint Expansion
-- Description: Updates the allowed values check constraint on the messages.type column.
--              Extends support to include generic attachment 'file' and WebRTC direct 'p2p-file' transfer types.

-- -------------------------------------------------------------
-- 1. Schema Alteration: messages_type_check Constraint
-- -------------------------------------------------------------

-- Drop legacy V1 message type constraint
ALTER TABLE public.messages 
  DROP CONSTRAINT IF EXISTS messages_type_check;

-- Add updated check constraint with V5 asset types
ALTER TABLE public.messages 
  ADD CONSTRAINT messages_type_check CHECK (type IN ('text', 'image', 'audio', 'file', 'p2p-file'));
