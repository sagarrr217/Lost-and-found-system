import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'navy' | 'secondary' | 'ghost' | 'danger' | 'danger-outline';
export type ButtonSize = 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const variantClass =
    variant === 'primary'
      ? 'ui-btn-primary'
      : variant === 'navy'
        ? 'ui-btn-navy'
        : variant === 'secondary'
          ? 'ui-btn-secondary'
          : variant === 'ghost'
            ? 'ui-btn-ghost'
            : variant === 'danger'
              ? 'ui-btn-danger'
              : 'ui-btn-danger-outline';

  const sizeClass = size === 'lg' ? 'ui-btn-lg' : '';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`ui-btn ${variantClass} ${sizeClass} ${className}`.trim()}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

interface FieldLabelProps {
  htmlFor: string;
  children: React.ReactNode;
  required?: boolean;
  hint?: string;
  hintId?: string;
}

export function FieldLabel({ htmlFor, children, required = false, hint, hintId }: FieldLabelProps) {
  return (
    <div className="mb-2 space-y-0.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-[var(--text-primary)]">
        {children}
        {required && (
          <span className="ml-1.5 text-xs font-medium text-[var(--text-muted)]">
            (required)
          </span>
        )}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-[var(--text-muted)]">
          {hint}
        </p>
      )}
    </div>
  );
}

export function SectionHeader({
  step,
  title,
  description,
}: {
  step?: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="space-y-1 border-b border-[var(--border-subtle)] pb-4">
      <div className="flex items-center gap-2">
        {step && (
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--brand-teal-soft)] px-2 text-xs font-bold text-[var(--brand-teal)]">
            {step}
          </span>
        )}
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
      </div>
      {description && <p className="text-sm text-[var(--text-secondary)]">{description}</p>}
    </div>
  );
}
