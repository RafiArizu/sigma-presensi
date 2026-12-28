-- Remove divisi column from sigma_presensi.peserta (divisions are used only for participant_evaluations.posisi_sesuai).
SET search_path TO sigma_presensi;

ALTER TABLE sigma_presensi.peserta
  DROP COLUMN IF EXISTS divisi;

DROP TYPE IF EXISTS sigma_presensi.peserta_divisi;
