import styles from '../styles/components-reusable/FullPageLoading.module.css';

type FullPageLoadingProps = {
  kicker?: string;
  title?: string;
  description?: string;
};

export default function FullPageLoading({
  kicker = 'SIGMA',
  title = 'Memuat halaman...',
  description = 'Menyiapkan tampilan halaman...',
}: FullPageLoadingProps) {
  return (
    <main className={`admin-shell ${styles.loadingPage}`} aria-busy="true">
      <section className={styles.loadingPanel} role="status" aria-live="polite">
        <div className={styles.loadingIcon} aria-hidden="true">
          <span className={styles.loadingSpinner} />
        </div>
        <p className="admin-kicker">{kicker}</p>
        <h1 className={styles.loadingTitle}>{title}</h1>
        <p className={styles.loadingDescription}>{description}</p>
      </section>
    </main>
  );
}
