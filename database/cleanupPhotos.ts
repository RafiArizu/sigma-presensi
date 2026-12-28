import { closeActivityLoggers } from '../adapters/activityLogger.js';
import { pool } from '../config/database.js';
import { cleanupExpiredAttendancePhotos } from '../services/PhotoRetention.service.js';

try {
  const result = await cleanupExpiredAttendancePhotos();
  console.log(
    `Cleanup retensi foto selesai: diperiksa=${result.checkedCount}, dihapus=${result.deletedCount}, fileHilang=${result.missingFileCount}, gagal=${result.failedCount}`,
  );
  if (result.failedCount > 0) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Cleanup retensi foto gagal dijalankan.');
  process.exitCode = 1;
} finally {
  await closeActivityLoggers();
  await pool.end();
}
