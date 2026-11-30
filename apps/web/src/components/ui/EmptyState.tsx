import type { ReactNode } from 'react';

export function EmptyState({ title, description, action }: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className="state-card" aria-live="polite">
      <span className="state-card__mark" aria-hidden="true">○</span>
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </section>
  );
}
