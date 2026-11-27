-- Add optional phone number column on sigma_presensi.users so all user roles can store phone numbers.
SET search_path TO sigma_presensi;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS no_telp VARCHAR(32) DEFAULT NULL;
