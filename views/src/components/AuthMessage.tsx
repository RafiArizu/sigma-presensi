import { useEffect } from 'react';

type AuthMessageProps = {
  message: string;
  status?: 'error' | 'success';
  onClose: () => void;
};

export default function AuthMessage({ message, status = 'error', onClose }: AuthMessageProps) {
  useEffect(() => {
    if (!message) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div className="auth-message-layer" role="presentation">
      <div className={`auth-message auth-message-${status}`} role={status === 'error' ? 'alert' : 'status'} aria-live={status === 'error' ? 'assertive' : 'polite'}>
        <span className="auth-message-mark" aria-hidden="true">{status === 'error' ? '!' : 'OK'}</span>
        <p>{message}</p>
        <button type="button" className="auth-message-close" onClick={onClose} aria-label="Tutup pesan">x</button>
      </div>
    </div>
  );
}
