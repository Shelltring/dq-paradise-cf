import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

export function Field({ label, hint, error, children }: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {error ? <span className="field__error" role="alert">{error}</span>
        : hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ label, hint, error, id, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <Field label={label} hint={hint} error={error}>
      <input id={inputId} className="field__input" aria-invalid={Boolean(error)} {...props} />
    </Field>
  );
}

export function SelectInput({ label, hint, error, id, children, ...props }:
SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <Field label={label} hint={hint} error={error}>
      <select id={inputId} className="field__input" aria-invalid={Boolean(error)} {...props}>
        {children}
      </select>
    </Field>
  );
}
