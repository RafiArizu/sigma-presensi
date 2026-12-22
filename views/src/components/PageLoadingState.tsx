import type { ReactNode } from 'react';
import styles from '../styles/components-reusable/PageLoadingState.module.css';

type PageLoadingStateProps = {
  title: string;
  description: string;
  children?: ReactNode;
  className?: string;
};

export function PageLoadingSkeleton({ className }: { className?: string }) {
  return <span className={className ? `${styles.skeletonBox} ${className}` : styles.skeletonBox} aria-hidden="true" />;
}

export default function PageLoadingState({ title, description, children, className }: PageLoadingStateProps) {
  return (
    <div
      className={className ? `${styles.loadingShell} ${className}` : styles.loadingShell}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className={styles.loadingBanner}>
        <span className={styles.loadingSpinner} aria-hidden="true" />
        <div className={styles.loadingCopy}>
          <strong>{title}</strong>
          <span>{description}</span>
        </div>
      </div>
      {children}
    </div>
  );
}
