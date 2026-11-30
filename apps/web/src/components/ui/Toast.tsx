import { useEffect } from 'react';

export function Toast({ message, onDismiss, tone = 'success' }: {
  message: string;
  onDismiss: () => void;
  tone?: 'success' | 'error';
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 3200);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div className={`toast toast--${tone}`} role="status" aria-live="polite">
      {message}
      <button className="toast__close" type="button" onClick={onDismiss} aria-label="关闭提示">×</button>
    </div>
  );
}
