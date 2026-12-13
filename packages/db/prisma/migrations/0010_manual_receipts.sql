-- Receipts typed in by hand (docs/specs/receipts/manual-entry.md): no photo,
-- and a MANUAL parse status so nothing reads them as a failed or pending scan.
-- A photo is still all-or-nothing: both columns are set, or neither is.
ALTER TYPE "ParseStatus" ADD VALUE IF NOT EXISTS 'MANUAL';

BEGIN;

ALTER TABLE receipts ALTER COLUMN image_blob_name DROP NOT NULL;
ALTER TABLE receipts ALTER COLUMN image_content_type DROP NOT NULL;
ALTER TABLE receipts ADD CONSTRAINT receipts_image_pair_check
  CHECK ((image_blob_name IS NULL) = (image_content_type IS NULL));

COMMIT;
