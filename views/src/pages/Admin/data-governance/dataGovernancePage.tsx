import { useEffect, useMemo, useState, type FormEvent } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import UsersPageShell from '../users/usersPageShell';
import locationStyles from '../../../styles/lokasiPage.module.css';

type AttendancePhoto = {
  id: string;
  participant: string;
  capturedAt: string;
  location: string;
  retentionUntil: string;
  status: string;
};

type SummaryIconName = 'photos' | 'retention' | 'privacy';

const initialPhotos: AttendancePhoto[] = [];

function GovernanceSummaryIcon({ name }: { name: SummaryIconName }) {
  if (name === 'photos') {
    return (
      <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <circle cx="9" cy="10" r="1.5" />
        <path d="m21 15-4.5-4.5L7 19" />
      </svg>
    );
  }
  if (name === 'retention') {
    return (
      <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3.5 2" />
      </svg>
    );
  }
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="9" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg className="admin-user-reset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg className={locationStyles.glyph} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

export default function DataGovernancePage() {
  const [photos, setPhotos] = useState<AttendancePhoto[]>(initialPhotos);
  const [retentionDays, setRetentionDays] = useState(30);
  const [retentionDraft, setRetentionDraft] = useState(30);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [isRetentionOpen, setRetentionOpen] = useState(false);
  const [detailPhoto, setDetailPhoto] = useState<AttendancePhoto | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AttendancePhoto | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);

  useEffect(() => {
    const saved = Number(localStorage.getItem('sigma.retention.days'));
    if (Number.isFinite(saved) && saved > 0) {
      setRetentionDays(saved);
      setRetentionDraft(saved);
    }
  }, []);

  useEffect(() => {
    if (!isRetentionOpen && !detailPhoto && !pendingDelete) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setRetentionOpen(false);
      setDetailPhoto(null);
      setPendingDelete(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isRetentionOpen, detailPhoto, pendingDelete]);

  const query = search.trim().toLowerCase();
  const visiblePhotos = useMemo(() => {
    const filtered = photos.filter((photo) => {
      const matchesQuery = !query
        || `${photo.participant} ${photo.location} ${photo.id}`.toLowerCase().includes(query);
      const matchesStatus = statusFilter === 'all' || photo.status.toLowerCase() === statusFilter;
      return matchesQuery && matchesStatus;
    });
    return sortOrder === 'oldest' ? [...filtered].reverse() : filtered;
  }, [photos, query, statusFilter, sortOrder]);

  function openRetentionModal() {
    setRetentionDraft(retentionDays);
    setRetentionOpen(true);
  }

  function saveRetention(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = Math.min(3650, Math.max(1, Math.round(retentionDraft)));
    setRetentionDays(normalized);
    localStorage.setItem('sigma.retention.days', String(normalized));
    setRetentionOpen(false);
    setFeedback({ message: `Durasi retensi ${normalized} hari tersimpan`, variant: 'success' });
  }

  function confirmDeletePhoto() {
    if (!pendingDelete) return;
    setPhotos((current) => current.filter((photo) => photo.id !== pendingDelete.id));
    setPendingDelete(null);
    setFeedback({ message: 'Metadata foto presensi berhasil dihapus', variant: 'danger' });
  }

  function resetFilters() {
    setSearch('');
    setStatusFilter('all');
    setSortOrder('newest');
  }

  return (
    <UsersPageShell
      role="super_admin"
      eyebrow="SUPER ADMIN / KELOLA DATA"
      title="Kelola Penyimpanan Data"
      description="Atur kebijakan retensi dan pantau metadata foto presensi."
    >
      <section className={`${locationStyles.heroCard} ${locationStyles.userHeroCard}`}>
        <div>
          <span className={locationStyles.kicker}>KEBIJAKAN &amp; RETENSI</span>
          <h1>Kelola Penyimpanan Data</h1>
          <p>File foto tetap privat dan dihapus otomatis sesuai durasi retensi yang ditetapkan.</p>
        </div>
        <button className={locationStyles.primaryButton} type="button" onClick={openRetentionModal}>
          <SlidersIcon />
          Atur Retensi
        </button>
      </section>

      <section className="users-overview" aria-label="Ringkasan penyimpanan foto">
        <article className="users-overview-card users-overview-card-purple">
          <span className="users-overview-icon"><GovernanceSummaryIcon name="photos" /></span>
          <div>
            <p>Total foto tersimpan</p>
            <strong>{photos.length}</strong>
          </div>
        </article>
        <article className="users-overview-card users-overview-card-teal">
          <span className="users-overview-icon"><GovernanceSummaryIcon name="retention" /></span>
          <div>
            <p>Durasi hapus otomatis</p>
            <strong>{retentionDays} hari</strong>
          </div>
        </article>
        <article className="users-overview-card users-overview-card-gold">
          <span className="users-overview-icon"><GovernanceSummaryIcon name="privacy" /></span>
          <div>
            <p>Akses penyimpanan</p>
            <strong>Privat</strong>
          </div>
        </article>
      </section>

      <section className="users-toolbar admin-users-toolbar" aria-label="Filter daftar foto presensi">
        <label className="users-search">
          <span>Cari foto</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Ketik nama peserta, lokasi, atau ID foto"
          />
        </label>
        <label className="users-filter">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Semua status</option>
            <option value="available">Tersedia</option>
            <option value="expired">Kedaluwarsa</option>
          </select>
        </label>
        <label className="users-filter">
          <span>Urutan</span>
          <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as 'newest' | 'oldest')}>
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
          </select>
        </label>
        <button
          className="admin-users-reset-action"
          type="button"
          onClick={resetFilters}
          aria-label="Reset filter"
          title="Reset filter"
        >
          <ResetIcon />
        </button>
      </section>

      <section className="staff-participants-card" aria-labelledby="attendance-photo-title">
        <div className="staff-participants-toolbar">
          <div>
            <span className="admin-kicker">PENYIMPANAN FOTO</span>
            <h2 id="attendance-photo-title">Daftar foto presensi</h2>
          </div>
        </div>

        <BlueScrollArea className="staff-participants-table-wrap admin-users-table-wrap">
          <table className="staff-participants-table admin-governance-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>Foto Presensi</th>
                <th>Akun peserta yang presensi</th>
                <th>Lokasi dan Waktu foto</th>
                <th>Retensi otomatis dihapus</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {visiblePhotos.length ? (
                visiblePhotos.map((photo, index) => (
                  <tr key={photo.id}>
                    <td>{index + 1}</td>
                    <td>
                      <span className="staff-placement-status staff-placement-status-active">Privat</span>
                      <small>{photo.status}</small>
                    </td>
                    <td>
                      <strong>{photo.participant}</strong>
                      <small>{photo.id}</small>
                    </td>
                    <td>
                      <strong>{photo.location}</strong>
                      <small>{photo.capturedAt}</small>
                    </td>
                    <td>{photo.retentionUntil}</td>
                    <td>
                      <div className="staff-participant-actions admin-user-actions">
                        <button type="button" onClick={() => setDetailPhoto(photo)}>Detail</button>
                        <button
                          type="button"
                          className="admin-user-delete-action"
                          onClick={() => setPendingDelete(photo)}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="staff-participants-empty" colSpan={6}>
                    {photos.length
                      ? 'Tidak ada data foto presensi yang sesuai filter.'
                      : 'Belum ada data foto presensi. Data akan tampil setelah endpoint attendance photos terhubung.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </BlueScrollArea>
      </section>

      {isRetentionOpen && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRetentionOpen(false);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="retention-modal-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">KEBIJAKAN RETENSI</span>
                  <h2 id="retention-modal-title">Durasi hapus foto otomatis</h2>
                </div>
                <button type="button" onClick={() => setRetentionOpen(false)} aria-label="Tutup">
                  ×
                </button>
              </div>
              <form className="user-form staff-participant-form staff-institution-form" onSubmit={saveRetention}>
                <div>
                  <aside className="staff-participant-note" role="note">
                    <span className="staff-participant-note-mark" aria-hidden="true">i</span>
                    <p>Penghapusan produksi mencabut akses dan menghapus file fisik dari storage sesuai durasi retensi ini.</p>
                  </aside>
                  <label>
                    <span className="staff-form-label-row">
                      Durasi retensi (hari)<span className="staff-required-mark" aria-hidden="true">*</span>
                    </span>
                    <input
                      type="number"
                      required
                      min={1}
                      max={3650}
                      value={retentionDraft}
                      onChange={(event) => setRetentionDraft(Number(event.target.value))}
                    />
                  </label>
                </div>
                <div className="staff-participant-form-actions">
                  <button className="secondary-action" type="button" onClick={() => setRetentionOpen(false)}>
                    Batal
                  </button>
                  <button className="primary-action" type="submit">
                    Simpan durasi
                  </button>
                </div>
              </form>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {detailPhoto && (
        <div
          className="user-create-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailPhoto(null);
          }}
        >
          <BlueScrollArea className="staff-participant-modal-scroll">
            <section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="photo-detail-title">
              <div className="staff-participant-modal-heading">
                <div>
                  <span className="admin-kicker">DETAIL FOTO PRESENSI</span>
                  <h2 id="photo-detail-title">{detailPhoto.participant}</h2>
                </div>
                <button type="button" onClick={() => setDetailPhoto(null)} aria-label="Tutup">
                  ×
                </button>
              </div>
              <div className="staff-participant-form">
                <label>
                  <span className="staff-form-label-row">ID Metadata</span>
                  <input value={detailPhoto.id} readOnly />
                </label>
                <label>
                  <span className="staff-form-label-row">Lokasi &amp; Waktu Foto</span>
                  <input value={`${detailPhoto.location} · ${detailPhoto.capturedAt}`} readOnly />
                </label>
                <label>
                  <span className="staff-form-label-row">Retensi Otomatis</span>
                  <input value={detailPhoto.retentionUntil} readOnly />
                </label>
                <div className="staff-participant-form-actions">
                  <button className="secondary-action" type="button" onClick={() => setDetailPhoto(null)}>
                    Tutup
                  </button>
                </div>
              </div>
            </section>
          </BlueScrollArea>
        </div>
      )}

      {pendingDelete && (
        <div
          className="user-delete-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPendingDelete(null);
          }}
        >
          <section
            className="user-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-photo-title"
            aria-describedby="delete-photo-description"
          >
            <div className="user-delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </div>
            <p className="admin-kicker">Konfirmasi hapus</p>
            <h2 id="delete-photo-title">Hapus metadata foto ini?</h2>
            <p id="delete-photo-description">
              Metadata foto milik <strong>{pendingDelete.participant}</strong> akan dihapus dari daftar penyimpanan data.
            </p>
            <div className="user-delete-modal-actions">
              <button type="button" className="user-delete-cancel" onClick={() => setPendingDelete(null)}>
                Batal
              </button>
              <button type="button" className="user-delete-confirm" onClick={confirmDeletePhoto}>
                Hapus metadata
              </button>
            </div>
          </section>
        </div>
      )}

      {feedback && (
        <LocationFeedback
          message={feedback.message}
          variant={feedback.variant}
          resource="governance"
          onClose={() => setFeedback(null)}
        />
      )}
    </UsersPageShell>
  );
}
