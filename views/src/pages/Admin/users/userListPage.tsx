import { useEffect, useState } from 'react';
import BlueScrollArea from '../../../components/BlueScrollArea';
import LocationFeedback from '../../../components/LocationFeedback';
import UsersPageShell from './usersPageShell';
import { matchesIndonesianPhoneQuery } from '../../../utils/phone';
import { UserCreateForm } from './userCreatePage';
import { UserEditForm } from './userEditPage';
import { UserDetailCard } from './userDetailPage';
import locationStyles from '../../../styles/lokasiPage.module.css';
type UserSummaryIcon = 'users' | 'staff' | 'participants';

function UserSummaryIconView({ name }: { name: UserSummaryIcon }) {
  const paths: Record<UserSummaryIcon, string> = {
    users: 'M16 19v-1.4a3.6 3.6 0 0 0-3.6-3.6H6.6A3.6 3.6 0 0 0 3 17.6V19m6-7a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm5.4-6.2a3.5 3.5 0 0 1 0 6.4M15.4 14a3.6 3.6 0 0 1 4.6 3.4V19',
    staff: 'M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 7a7 7 0 0 1 14 0',
    participants: 'M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 7a7 7 0 0 1 14 0',
  };

  return <svg className="dashboard-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

type UserRecord = { id: string; name: string; accountName?: string; email: string | null; phone?: string | null; role: string; status: string; deletedAt?: string | null };

function ResetIcon() {
  return (
    <svg className="admin-user-reset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg className="admin-user-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="admin-user-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M10 11v6M14 11v6" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </svg>
  );
}

function roleLabel(role: string) {
  return role === 'staff_presensi' ? 'Staff Presensi' : role === 'peserta' ? 'Peserta' : role;
}

function statusLabel(user: UserRecord) {
  if (user.deletedAt) return 'Akun Dihapus';
  return user.status === 'active' ? 'Aktif' : 'Non Aktif';
}

function statusTone(user: UserRecord) {
  if (user.deletedAt) return 'deleted';
  return user.status === 'active' ? 'active' : 'completed';
}

export default function UserListPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<UserRecord | null>(null);
  const [pendingPermanentDelete, setPendingPermanentDelete] = useState<UserRecord | null>(null);
  const [restoredUser, setRestoredUser] = useState<UserRecord | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; variant: 'success' | 'danger' } | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [isCreateOpen, setCreateOpen] = useState(() => new URLSearchParams(window.location.search).get('create') === '1');
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [viewingUser, setViewingUser] = useState<UserRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('create') === '1') {
      window.history.replaceState({}, '', '/super-admin/users');
    }
    fetch('/api/admin/users', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Gagal mengambil daftar user');
        return response.json() as Promise<{ users: UserRecord[] }>;
      })
      .then(({ users: records }) => setUsers(records))
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!pendingDelete && !pendingPermanentDelete && !restoredUser && !isCreateOpen && !editingUser && !viewingUser) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDeleting) { setPendingDelete(null); setPendingPermanentDelete(null); setRestoredUser(null); setCreateOpen(false); setEditingUser(null); setViewingUser(null); }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [pendingDelete, pendingPermanentDelete, restoredUser, isCreateOpen, editingUser, viewingUser, isDeleting]);

  const query = search.trim().toLowerCase();
  const filteredUsers = users.filter((user) => {
    const matchesQuery = !query
      || `${user.accountName ?? ''} ${user.name} ${user.email ?? ''}`.toLowerCase().includes(query)
      || matchesIndonesianPhoneQuery(user.phone, query);
    const matchesRole = role === 'all' || user.role === role;
    const isDeleted = Boolean(user.deletedAt);
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'deleted' ? isDeleted : !isDeleted && (statusFilter === 'active' ? user.status === 'active' : user.status !== 'active'));
    return matchesQuery && matchesRole && matchesStatus;
  });

  const resetFilters = () => {
    setSearch('');
    setRole('all');
    setStatusFilter('all');
  };

  const deleteUser = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    setError('');
    const response = await fetch(`/api/admin/users/${pendingDelete.id}`, { method: 'DELETE', credentials: 'include' });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setError(body?.message ?? 'User gagal dihapus');
      setIsDeleting(false);
      return;
    }
    const deletedAt = new Date().toISOString();
    setUsers((current) => current.map((item) => item.id === pendingDelete.id ? { ...item, deletedAt } : item));
    setPendingDelete(null);
    setIsDeleting(false);
  };

  const restoreUser = async (user: UserRecord) => {
    setRestoringId(user.id);
    setError('');
    const response = await fetch(`/api/admin/users/${user.id}/restore`, { method: 'POST', credentials: 'include' });
    const body = await response.json().catch(() => null) as { user?: UserRecord; message?: string } | null;
    if (!response.ok || !body?.user) {
      setError(body?.message ?? 'Akun gagal dipulihkan');
      setRestoringId(null);
      return;
    }
    setUsers((current) => current.map((item) => item.id === user.id ? body.user! : item));
    setRestoringId(null);
    setRestoredUser(body.user);
  };

  const permanentDeleteUser = async () => {
    if (!pendingPermanentDelete) return;
    setIsDeleting(true);
    setError('');
    const response = await fetch(`/api/admin/users/${pendingPermanentDelete.id}/permanent`, { method: 'DELETE', credentials: 'include' });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { message?: string } | null;
      setError(body?.message ?? 'User gagal dihapus permanen');
      setIsDeleting(false);
      return;
    }
    setUsers((current) => current.filter((item) => item.id !== pendingPermanentDelete.id));
    setPendingPermanentDelete(null);
    setIsDeleting(false);
  };

  const activeUsers = users.filter((user) => !user.deletedAt);

  return (
    <UsersPageShell eyebrow="" title="" description="">
      <section className={`${locationStyles.heroCard} ${locationStyles.userHeroCard}`}><div><span className={locationStyles.kicker}>KONTROL PENGGUNA</span><h1>User Terdaftar</h1><p>Kelola akun dan akses pengguna SIGMA.</p></div><button className={locationStyles.primaryButton} type="button" onClick={() => setCreateOpen(true)}><span aria-hidden="true">+</span>Tambah User</button></section>
      <section className="users-overview" aria-label="Ringkasan user"><article className="users-overview-card users-overview-card-purple"><span className="users-overview-icon"><UserSummaryIconView name="users" /></span><div><p>Total akun</p><strong>{activeUsers.length}</strong></div></article><article className="users-overview-card users-overview-card-teal"><span className="users-overview-icon"><UserSummaryIconView name="staff" /></span><div><p>Staff Presensi</p><strong>{activeUsers.filter((user) => user.role === 'staff_presensi').length}</strong></div></article><article className="users-overview-card users-overview-card-gold"><span className="users-overview-icon"><UserSummaryIconView name="participants" /></span><div><p>Peserta Prakerin</p><strong>{activeUsers.filter((user) => user.role === 'peserta').length}</strong></div></article></section>
      <section className="users-toolbar admin-users-toolbar">
        <label className="users-search">
          <span>Cari user</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ketik username, email, atau nomor telepon" />
        </label>
        <label className="users-filter">
          <span>Role</span>
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="all">Semua role</option>
            <option value="staff_presensi">Staff Presensi</option>
            <option value="peserta">Peserta</option>
          </select>
        </label>
        <label className="users-filter">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">Semua status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="deleted">Akun Dihapus</option>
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
      <section className="staff-participants-card" aria-label="User terdaftar">
        <div className="staff-participants-toolbar">
          <div>
            <span className="admin-kicker">DAFTAR PENGGUNA</span>
            <h2>User terdaftar</h2>
          </div>
        </div>
        {error && <p className="form-error">{error}</p>}
        <BlueScrollArea className="staff-participants-table-wrap admin-users-table-wrap">
          <table className="staff-participants-table admin-users-table">
            <thead>
              <tr>
                <th>Nama Akun</th>
                <th>User Name</th>
                <th>Email</th>
                <th>No. Telepon</th>
                <th>Role</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="staff-participants-empty">Memuat user...</td>
                </tr>
              ) : filteredUsers.length > 0 ? (
                filteredUsers.map((user) => {
                  const isDeleted = Boolean(user.deletedAt);
                  return (
                    <tr key={user.id}>
                      <td><strong>{user.accountName ?? user.name}</strong></td>
                      <td>{user.name}</td>
                      <td>{user.email ?? '-'}</td>
                      <td>{user.phone ?? '-'}</td>
                      <td>{roleLabel(user.role)}</td>
                      <td>
                        <span className={`staff-placement-status staff-placement-status-${statusTone(user)}`}>
                          {statusLabel(user)}
                        </span>
                      </td>
                      <td>
                        <div className="staff-participant-actions admin-user-actions">
                          <button type="button" disabled={isDeleted} onClick={() => setViewingUser(user)}>Detail</button>
                          <button type="button" disabled={isDeleted} onClick={() => setEditingUser(user)}>Edit</button>
                          <button type="button" className="admin-user-delete-action" disabled={isDeleted} onClick={() => setPendingDelete(user)}>Hapus</button>
                          <button
                            type="button"
                            className="admin-user-icon-action admin-user-restore-action"
                            disabled={!isDeleted || restoringId === user.id}
                            onClick={() => void restoreUser(user)}
                            aria-label={`Pulihkan akun ${user.name}`}
                            title={isDeleted ? 'Pulihkan akun' : 'Akun belum dihapus'}
                          >
                            <RestoreIcon />
                          </button>
                          <button
                            type="button"
                            className="admin-user-icon-action admin-user-trash-action"
                            onClick={() => setPendingPermanentDelete(user)}
                            aria-label={`Hapus permanen ${user.name}`}
                            title="Hapus permanen"
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td className="staff-participants-empty" colSpan={7}>Tidak ada user yang sesuai filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </BlueScrollArea>
      </section>
      {viewingUser && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingUser(null); }}><BlueScrollArea className="staff-participant-modal-scroll"><section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="detail-user-title"><UserDetailCard userId={viewingUser.id} onClose={() => setViewingUser(null)} /></section></BlueScrollArea></div>}
      {editingUser && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setEditingUser(null); setViewingUser(null); } }}><BlueScrollArea className="staff-participant-modal-scroll"><section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="edit-user-title"><UserEditForm userId={editingUser.id} onCancel={() => setEditingUser(null)} onSuccess={() => { setEditingUser(null); setViewingUser(null); window.location.reload(); }} /></section></BlueScrollArea></div>}
      {isCreateOpen && <div className="user-create-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false); }}><BlueScrollArea className="staff-participant-modal-scroll"><section className="user-create-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title"><UserCreateForm onCancel={() => setCreateOpen(false)} onSuccess={(createdUser) => { setCreateOpen(false); setUsers((current) => [createdUser, ...current]); setViewingUser(createdUser); setFeedback({ message: 'Akun Berhasil Ditambahkan', variant: 'success' }); }} /></section></BlueScrollArea></div>}
      {feedback && <LocationFeedback message={feedback.message} variant={feedback.variant} resource="user" onClose={() => setFeedback(null)} />}
      {pendingDelete && <div className="user-delete-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isDeleting) setPendingDelete(null); }}>
        <section className="user-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-user-title" aria-describedby="delete-user-description">
          <div className="user-delete-modal-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></div>
          <p className="admin-kicker">Soft delete user</p>
          <h2 id="delete-user-title">Nonaktifkan akun ini?</h2>
          <p id="delete-user-description">User <strong>{pendingDelete.name}</strong> akan berstatus <strong>Akun Dihapus</strong> dan dapat dipulihkan kembali.</p>
          <div className="user-delete-modal-actions"><button type="button" className="user-delete-cancel" disabled={isDeleting} onClick={() => setPendingDelete(null)}>Batal</button><button type="button" className="user-delete-confirm" disabled={isDeleting} onClick={deleteUser}>{isDeleting ? 'Menghapus...' : 'Hapus user'}</button></div>
        </section>
      </div>}
      {pendingPermanentDelete && <div className="user-delete-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isDeleting) setPendingPermanentDelete(null); }}>
        <section className="user-delete-modal" role="dialog" aria-modal="true" aria-labelledby="permanent-delete-user-title" aria-describedby="permanent-delete-user-description">
          <div className="user-delete-modal-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></div>
          <p className="admin-kicker">Hapus permanen</p>
          <h2 id="permanent-delete-user-title">Hapus permanen akun ini?</h2>
          <p id="permanent-delete-user-description">User <strong>{pendingPermanentDelete.name}</strong> akan dihapus permanen dari database dan tidak dapat dipulihkan.</p>
          <div className="user-delete-modal-actions"><button type="button" className="user-delete-cancel" disabled={isDeleting} onClick={() => setPendingPermanentDelete(null)}>Batal</button><button type="button" className="user-delete-confirm" disabled={isDeleting} onClick={permanentDeleteUser}>{isDeleting ? 'Menghapus...' : 'Hapus permanen'}</button></div>
        </section>
      </div>}
      {restoredUser && <div className="user-delete-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRestoredUser(null); }}>
        <section className="user-delete-modal user-restore-modal" role="status" aria-live="polite" aria-labelledby="restore-user-title" aria-describedby="restore-user-description">
          <div className="user-delete-modal-icon user-restore-modal-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.2 4.2L19 6.5" /></svg></div>
          <p className="admin-kicker">Pemulihan akun</p>
          <h2 id="restore-user-title">Akun Berhasil Di Pulihkan</h2>
          <p id="restore-user-description">User <strong>{restoredUser.name}</strong> telah dipulihkan dari status hapus dan kembali tersedia pada daftar pengguna.</p>
          <div className="user-delete-modal-actions"><button type="button" className="user-restore-confirm" onClick={() => setRestoredUser(null)}>Tutup</button></div>
        </section>
      </div>}    </UsersPageShell>
  );
}






