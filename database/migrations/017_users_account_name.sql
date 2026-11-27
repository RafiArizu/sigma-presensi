-- Add nullable nama_akun column on sigma_presensi.users to separate display account name from generated username.
SET search_path TO sigma_presensi;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS nama_akun VARCHAR(150) DEFAULT NULL;
