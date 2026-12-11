-- Enforce PT. Vaiotech division values as a PostgreSQL ENUM column on sigma_presensi.peserta.
SET search_path TO sigma_presensi;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'peserta_divisi' AND n.nspname = 'sigma_presensi'
  ) THEN
    CREATE TYPE sigma_presensi.peserta_divisi AS ENUM (
      'NOC (Network Operational Center)',
      'Digital Marketing',
      'Teknisi',
      'Sales',
      'Admin',
      'Customer Service',
      'RND (Research and Development)'
    );
  END IF;
END
$$;

ALTER TABLE sigma_presensi.peserta
  ALTER COLUMN divisi DROP DEFAULT;

ALTER TABLE sigma_presensi.peserta
  ALTER COLUMN divisi TYPE sigma_presensi.peserta_divisi
  USING (
    CASE
      WHEN divisi IN (
        'NOC (Network Operational Center)',
        'Digital Marketing',
        'Teknisi',
        'Sales',
        'Admin',
        'Customer Service',
        'RND (Research and Development)'
      ) THEN divisi::sigma_presensi.peserta_divisi
      ELSE NULL
    END
  );

ALTER TABLE sigma_presensi.peserta
  ALTER COLUMN divisi SET DEFAULT NULL;
