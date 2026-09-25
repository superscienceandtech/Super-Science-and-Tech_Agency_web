-- P8 document storage metadata. Existing client_documents rows are preserved.
-- No storage objects or document rows are seeded.

ALTER TABLE client_documents
  ADD COLUMN content_sha256 TEXT;

ALTER TABLE client_documents
  ADD CONSTRAINT client_documents_content_sha256_format
  CHECK (content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX client_documents_storage_key_key
  ON client_documents (storage_key)
  WHERE storage_key IS NOT NULL;
