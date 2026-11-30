import { Button } from './Button';

export function ErrorState({ message, traceId, onRetry }: {
  message: string;
  traceId?: string | undefined;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <section className="state-card state-card--error" role="alert">
      <span className="state-card__mark" aria-hidden="true">!</span>
      <h2>这一步没走通</h2>
      <p>{message}</p>
      {traceId ? <small>追踪号：{traceId}</small> : null}
      {onRetry ? <Button variant="secondary" onClick={onRetry}>再试一次</Button> : null}
    </section>
  );
}
