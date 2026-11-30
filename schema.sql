PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS device_images (
  id TEXT PRIMARY KEY,
  brand TEXT NOT NULL,
  model_name TEXT NOT NULL,
  model_number TEXT NOT NULL,
  codename TEXT NOT NULL,
  image_url TEXT NOT NULL,
  image_sha256 TEXT NOT NULL,
  image_source TEXT NOT NULL,
  source_page_url TEXT NOT NULL,
  creator TEXT NOT NULL,
  license TEXT NOT NULL,
  license_url TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  match_score INTEGER NOT NULL CHECK(match_score BETWEEN 0 AND 100),
  quality_score INTEGER NOT NULL CHECK(quality_score BETWEEN 0 AND 100),
  verification_status TEXT NOT NULL CHECK(verification_status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(brand, model_number, codename)
);
CREATE INDEX IF NOT EXISTS idx_device_images_exact ON device_images(brand, model_number, codename, verification_status);
CREATE INDEX IF NOT EXISTS idx_device_images_status ON device_images(verification_status, updated_at);
