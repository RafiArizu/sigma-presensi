import { useEffect, useState } from 'react';

type UserRecord = { id: string; name: string; accountName?: string; email: string | null; phone?: string | null; role: string; status: string; passwordChanged?: boolean };
type UserDetailCardProps = { userId: string; onClose?: () => void };
type DetailIconType = 'user' | 'email' | 'phone' | 'program' | 'status';

function roleLabel(role: string) { return role === 'staff_presensi' ? 'Staff Presensi' : role === 'peserta' ? 'Peserta Prakerin' : role; }
function statusLabel(status: string) { return status === 'active' ? 'Aktif' : status === 'inactive' ? 'Non Aktif' : status; }

function UserIcon() {
  return (
    <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

function DetailIcon({ type }: { type: DetailIconType }) {
  const paths: Record<DetailIconType, React.ReactNode> = {
    user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
    email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></>,
    phone: <><path d="M7 3.5h3l1.2 4-2 1.5a14 14 0 0 0 5.3 5.3l1.5-2 4 1.2v3c0 1.1-.9 2-2 2C10.3 18.5 5.5 13.7 5.5 7c0-1.9.6-3.5 1.5-3.5Z" /></>,
    program: <><path d="M4 7h16v13H4z" /><path d="M8 7V5h8v2M8 12h8" /></>,
    status: <><circle cx="12" cy="12" r="9" /><path d="m9 12 2 2 4-4" /></>,
  };
  return <svg className="staff-participant-detail-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type]}</svg>;
}

export function UserDetailCard({ userId, onClose }: UserDetailCardProps) {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { credentials: 'include' }).then(async (response) => { if (!response.ok) throw new Error('User tidak ditemukan'); return response.json() as Promise<{ user: UserRecord }>; }).then(({ user: record }) => setUser(record)).catch((reason: Error) => setError(reason.message)); }, [userId]);

  const closeAction = onClose ?? (() => window.history.back());
  const displayName = user ? (user.accountName ?? user.name) : 'Detail akun';

  if (error) {
    return (
      <>
        <div className="staff-participant-modal-heading">
          <div>
            <span className="admin-kicker">DETAIL PENGGUNA</span>
            <h2 id="detail-user-title">Detail akun</h2>
          </div>
          <button type="button" onClick={closeAction} aria-label="Tutup">×</button>
        </div>
        <div className="user-detail-body">
          <p className="form-error" role="alert">{error}</p>
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <div className="staff-participant-modal-heading">
          <div>
            <span className="admin-kicker">DETAIL PENGGUNA</span>
            <h2 id="detail-user-title">Detail akun</h2>
          </div>
          <button type="button" onClick={closeAction} aria-label="Tutup">×</button>
        </div>
        <div className="user-detail-body">
          <p className="user-detail-loading">Memuat data user...</p>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="staff-participant-modal-heading">
        <div>
          <span className="admin-kicker">DETAIL PENGGUNA</span>
          <h2 id="detail-user-title">{displayName}</h2>
        </div>
        <button type="button" onClick={closeAction} aria-label="Tutup">×</button>
      </div>
      <div className="staff-participant-detail-profile">
        <span className="staff-participant-profile-icon"><UserIcon /></span>
        <div>
          <span>Profil pengguna</span>
          <strong>{displayName}</strong>
        </div>
      </div>
      {user.passwordChanged !== undefined && (
        <aside className="staff-participant-note staff-participant-password-note" role="note">
          <span className="staff-participant-note-mark" aria-hidden="true">!</span>
          <p>{user.passwordChanged ? 'note : password default sudah di ubah oleh pengguna' : <>password default : <strong>prakerin@vt.net</strong> pengguna belum merubah password</>}</p>
        </aside>
      )}
      <div className="staff-participant-detail-grid">
        <span className="staff-participant-detail-item"><div><small>Nama akun</small><strong>{displayName}</strong></div><DetailIcon type="user" /></span>
        <span className="staff-participant-detail-item"><div><small>Username</small><strong>{user.name}</strong></div><DetailIcon type="user" /></span>
        <span className="staff-participant-detail-item"><div><small>Email</small><strong>{user.email || '-'}</strong></div><DetailIcon type="email" /></span>
        <span className="staff-participant-detail-item"><div><small>No. telepon</small><strong>{user.phone || '-'}</strong></div><DetailIcon type="phone" /></span>
        <span className="staff-participant-detail-item"><div><small>Role</small><strong>{roleLabel(user.role)}</strong></div><DetailIcon type="program" /></span>
        <span className="staff-participant-detail-item"><div><small>Status akun</small><strong>{statusLabel(user.status)}</strong></div><DetailIcon type="status" /></span>
      </div>
    </>
  );
}