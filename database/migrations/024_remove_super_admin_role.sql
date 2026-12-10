-- Remove legacy super_admin role, purge its persisted sessions/tokens, and narrow users_role_check to peserta & staff_presensi.
SET search_path TO sigma_presensi;

DO $$
DECLARE
  sa_ids BIGINT[];
  fallback_staff_id BIGINT;
BEGIN
  SELECT ARRAY_AGG(id) INTO sa_ids
  FROM sigma_presensi.users
  WHERE role = 'super_admin';

  IF sa_ids IS NOT NULL AND array_length(sa_ids, 1) > 0 THEN
    -- 1. Revoke any persisted Express sessions belonging to super_admin users.
    DELETE FROM public.express_sessions
    WHERE (sess::jsonb ->> 'userId') = ANY (
      SELECT id::text FROM unnest(sa_ids) AS id
    );

    -- 2. Detach historical audit_events actor references safely (nullable column).
    UPDATE sigma_presensi.audit_events
    SET actor_user_id = NULL
    WHERE actor_user_id = ANY (sa_ids);

    -- 3. Reassign any master records owned by super_admin to an active staff_presensi account if available.
    SELECT id INTO fallback_staff_id
    FROM sigma_presensi.users
    WHERE role = 'staff_presensi' AND deleted_at IS NULL
    ORDER BY id
    LIMIT 1;

    IF fallback_staff_id IS NOT NULL THEN
      UPDATE sigma_presensi.location
      SET created_by = fallback_staff_id
      WHERE created_by = ANY (sa_ids);

      UPDATE sigma_presensi.institut_pendidikan ip
      SET created_by = fallback_staff_id
      WHERE ip.created_by = ANY (sa_ids)
        AND NOT EXISTS (
          SELECT 1
          FROM sigma_presensi.institut_pendidikan existing
          WHERE existing.created_by = fallback_staff_id
            AND existing.jenis_institut = ip.jenis_institut
            AND existing.nama_institut = ip.nama_institut
            AND existing.deleted_at IS NULL
        );
    END IF;

    -- 4. Remove super_admin token/session rows and legacy super_admin user rows.
    DELETE FROM sigma_presensi.sessions WHERE user_id = ANY (sa_ids);
    DELETE FROM sigma_presensi.account_tokens WHERE user_id = ANY (sa_ids) OR issued_by = ANY (sa_ids);
    DELETE FROM sigma_presensi.consent_records WHERE user_id = ANY (sa_ids);
    DELETE FROM sigma_presensi.users WHERE id = ANY (sa_ids) AND role = 'super_admin';
  END IF;
END $$;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('peserta', 'staff_presensi'));
