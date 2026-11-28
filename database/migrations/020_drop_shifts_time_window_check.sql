/*  */-- Allow flexible shift hours for future schedule changes while keeping end_shift > start_shift.
SET search_path TO sigma_presensi;

ALTER TABLE shifts
  DROP CONSTRAINT IF EXISTS shifts_time_window_check;
