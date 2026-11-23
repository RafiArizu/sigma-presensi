export default function SessionExpiredState() {
  return (
    <main className="session-expired-page">
      <section className="session-expired-card" aria-labelledby="session-expired-title">
        <p className="session-expired-kicker">SIGMA / AUTHENTICATION</p>
        <h1 id="session-expired-title">Sesi Telah Habis</h1>
        <p className="session-expired-copy">Silahkan login kembali.</p>
        <a className="session-expired-action" href="/login">Kembali Ke Halaman Login</a>
      </section>
    </main>
  );
}
