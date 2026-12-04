-- The group token, encrypted so the organizer's screen can show the same link
-- again (ADR-0021). Lookup stays on group_token_hash; links issued before this
-- column have no ciphertext and are shown as "make a new link".
BEGIN;

ALTER TABLE receipts ADD COLUMN group_token_ciphertext TEXT;

COMMIT;
