import {
  Archive,
  Backpack,
  BookOpen,
  CheckCircle2,
  Clock,
  IdCard,
  KeyRound,
  Laptop,
  Package,
  ShieldCheck,
  Shirt,
  Sparkles,
  Wallet,
  Watch,
} from 'lucide-react';
import type { ClaimStatus, ItemStatus, UserRole } from '../types/domain';

export function CategoryIcon({ icon, className = 'h-4 w-4' }: { icon?: string; className?: string }) {
  switch (icon) {
    case 'Laptop':
      return <Laptop className={className} aria-hidden="true" />;
    case 'Wallet':
      return <Wallet className={className} aria-hidden="true" />;
    case 'IdCard':
      return <IdCard className={className} aria-hidden="true" />;
    case 'KeyRound':
      return <KeyRound className={className} aria-hidden="true" />;
    case 'BookOpen':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'Backpack':
      return <Backpack className={className} aria-hidden="true" />;
    case 'Shirt':
      return <Shirt className={className} aria-hidden="true" />;
    case 'Watch':
      return <Watch className={className} aria-hidden="true" />;
    default:
      return <Package className={className} aria-hidden="true" />;
  }
}

export function StatusBadge({ status, mode = 'found' }: { status: ItemStatus; mode?: 'found' | 'lost' }) {
  if (status === 'returned') {
    return (
      <span className="type-caption inline-flex items-center gap-1.5 rounded-full bg-[var(--status-returned-bg)] px-3 py-1 font-semibold text-[var(--status-returned-fg)]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {mode === 'lost' ? 'Recovered' : 'Returned'}
      </span>
    );
  }
  if (status === 'claim_pending') {
    return (
      <span className="type-caption inline-flex items-center gap-1.5 rounded-full bg-[var(--status-pending-bg)] px-3 py-1 font-semibold text-[var(--status-pending-fg)]">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {mode === 'lost' ? 'Match Pending' : 'Claim Pending'}
      </span>
    );
  }
  if (status === 'archived') {
    return (
      <span className="type-caption inline-flex items-center gap-1.5 rounded-full bg-[var(--status-archived-bg)] px-3 py-1 font-semibold text-[var(--status-archived-fg)]">
        <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Archived
      </span>
    );
  }
  return (
    <span
      className={`type-caption inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${
        mode === 'lost'
          ? 'bg-[var(--status-lost-bg)] text-[var(--status-lost-fg)]'
          : 'bg-[var(--status-found-bg)] text-[var(--status-found-fg)]'
      }`}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {mode === 'lost' ? 'Still Missing' : 'Available'}
    </span>
  );
}

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const styles: Record<ClaimStatus, { label: string; cls: string }> = {
    pending: {
      label: 'Pending Review',
      cls: 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]',
    },
    needs_info: {
      label: 'Question Asked',
      cls: 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)]',
    },
    approved: {
      label: 'Approved',
      cls: 'bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]',
    },
    rejected: {
      label: 'Declined',
      cls: 'bg-[var(--status-lost-bg)] text-[var(--status-lost-fg)]',
    },
    withdrawn: {
      label: 'Withdrawn',
      cls: 'bg-[var(--status-archived-bg)] text-[var(--status-archived-fg)]',
    },
  };
  const info = styles[status];
  return (
    <span className={`type-caption inline-flex items-center rounded-full px-3 py-1 font-semibold ${info.cls}`}>
      {info.label}
    </span>
  );
}

export function VerifiedBadge({
  isVerified,
  role,
  compact = false,
}: {
  isVerified: boolean;
  role?: UserRole;
  compact?: boolean;
}) {
  if (!isVerified) return null;
  const label =
    role === 'faculty' || role === 'staff' || role === 'admin'
      ? 'Verified Staff/Faculty'
      : 'Verified Student/Staff';
  return (
    <span
      title={label}
      className="type-caption inline-flex items-center gap-1 rounded-full bg-[var(--brand-teal-soft)] px-2.5 py-0.5 font-semibold text-[var(--brand-teal)]"
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span>{label}</span>}
    </span>
  );
}
