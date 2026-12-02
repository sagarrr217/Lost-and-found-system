import React from 'react';
import { Loader2, Search, X } from 'lucide-react';

export type ButtonVariant = 'primary' | 'navy' | 'tinted' | 'secondary' | 'ghost' | 'danger' | 'danger-outline';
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
        : variant === 'tinted'
          ? 'ui-btn-tinted'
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

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  roleMode?: 'tablist' | 'group';
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  roleMode = 'group',
  className = '',
}: SegmentedControlProps<T>) {
  const isTablist = roleMode === 'tablist';

  return (
    <div
      role={isTablist ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      className={`segmented-control ${className}`.trim()}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role={isTablist ? 'tab' : undefined}
            aria-selected={isTablist ? active : undefined}
            aria-pressed={!isTablist ? active : undefined}
            data-active={active ? 'true' : 'false'}
            onClick={() => onChange(opt.value)}
            className="segmented-control-item"
          >
            {opt.icon && <span className="shrink-0" aria-hidden="true">{opt.icon}</span>}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`tabular-nums rounded-full px-2 py-0.5 text-xs font-bold ${
                  active
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-surface)]/80 text-[var(--text-muted)]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface SwitchToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
}

export function SwitchToggle({
  checked,
  onChange,
  id,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
}: SwitchToggleProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="switch-toggle"
    >
      <span className="switch-toggle-track" aria-hidden="true">
        <span className="switch-toggle-thumb" />
      </span>
    </button>
  );
}

interface SearchFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  className?: string;
  inputClassName?: string;
}

export function SearchField({
  id,
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel,
  ariaDescribedBy,
  className = '',
  inputClassName = '',
}: SearchFieldProps) {
  return (
    <div className={`relative flex items-center ${className}`.trim()}>
      <Search
        className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]"
        aria-hidden="true"
      />
      <input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onChange={(e) => onChange(e.target.value)}
        className={`field-control pl-10 ${value ? 'pr-12' : ''} [&::-webkit-search-cancel-button]:appearance-none ${inputClassName}`.trim()}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="ui-icon-btn absolute right-0 border-0 bg-transparent hover:bg-transparent hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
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
      <div className="flex items-center gap-2.5">
        {step && (
          <span className="tabular-nums inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-[var(--brand-teal-soft)] px-2 text-xs font-bold text-[var(--brand-teal)]">
            {step}
          </span>
        )}
        <h2 className="type-headline text-[var(--text-primary)]">{title}</h2>
      </div>
      {description && <p className="text-sm text-[var(--text-secondary)]">{description}</p>}
    </div>
  );
}
