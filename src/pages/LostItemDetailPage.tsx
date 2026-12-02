import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Edit3,
  Flag,
  Gift,
  MapPin,
  MessageSquare,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon, StatusBadge, VerifiedBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalDialog } from '../components/ModalDialog';
import { Button, FieldLabel } from '../components/ui/Primitives';
import type { LostItem, ReportReason } from '../types/domain';

export function LostItemDetailPage() {
  const { id } = useParams();
  const { user, isAdmin, refreshConversations } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [item, setItem] = useState<LostItem | null>(null);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('fraudulent');
  const [reportDetails, setReportDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const lost = await api.getLostItem(id);
      setItem(lost);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lost item.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return <div className="mx-auto max-w-5xl skeleton h-96 rounded-3xl" />;
  }

  if (error || !item) {
    return (
      <div className="mx-auto max-w-xl surface-card rounded-2xl p-8 text-center">
        <h1 className="type-title text-[var(--text-primary)]">Lost item report not found</h1>
        <p className="mt-2 text-base text-[var(--text-secondary)]">
          {error || 'This report may have been removed.'}
        </p>
        <Link to="/lost" className="ui-btn ui-btn-navy mt-5">
          Back to Lost Items
        </Link>
      </div>
    );
  }

  const isOwner = user?.id === item.reporter_id;
  const canManage = isOwner || isAdmin;

  const recoverySteps = [
    {
      num: '1',
      title: 'Missing Report Filed',
      detail: item.lost_date,
      state: 'done' as const,
    },
    {
      num: '2',
      title: 'Campus Search & Outreach',
      detail:
        item.status === 'returned'
          ? 'Finder connected'
          : item.status === 'archived'
            ? 'Listing closed'
            : 'Visible to campus finders',
      state: item.status === 'returned' ? ('done' as const) : item.status === 'available' || item.status === 'claim_pending' ? ('active' as const) : ('upcoming' as const),
    },
    {
      num: '3',
      title: item.status === 'archived' ? 'Archived' : 'Recovered',
      detail:
        item.status === 'returned'
          ? item.recovered_at
            ? `Recovered ${item.recovered_at.slice(0, 10)}`
            : 'Returned to owner'
          : item.status === 'archived'
            ? 'Closed by owner'
            : 'Awaiting match',
      state: item.status === 'returned' ? ('done' as const) : item.status === 'archived' ? ('active' as const) : ('upcoming' as const),
    },
  ];

  const handleContactOwner = async () => {
    if (!user) {
      showToast({ title: 'Sign in required', description: 'Please sign in to contact the owner.', tone: 'info' });
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const conv = await api.openConversation({ item_type: 'lost', item_id: item.id });
      await refreshConversations();
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      showToast({ title: 'Could not open chat', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkRecovered = async () => {
    setBusy(true);
    try {
      await api.updateLostItem(item.id, { status: 'returned' });
      showToast({ title: 'Marked as Recovered', tone: 'success' });
      await loadData();
    } catch (err) {
      showToast({ title: 'Update failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    setBusy(true);
    try {
      const next = item.status === 'archived' ? 'available' : 'archived';
      await api.updateLostItem(item.id, { status: next });
      showToast({ title: next === 'archived' ? 'Report archived' : 'Report reopened', tone: 'success' });
      await loadData();
    } catch (err) {
      showToast({ title: 'Update failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await api.deleteLostItem(item.id);
      showToast({ title: 'Lost report deleted', tone: 'success' });
      navigate('/lost');
    } catch (err) {
      showToast({ title: 'Delete failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
      setDeleteConfirmOpen(false);
    }
  };

  const handleSafetyReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.submitModerationReport({
        target_type: 'lost_item',
        target_id: item.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      showToast({ title: 'Report submitted', description: res.message, tone: 'success' });
    } catch (err) {
      showToast({ title: 'Submission failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/lost"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Lost Items
        </Link>

        {!isOwner && user && (
          <Button variant="danger-outline" onClick={() => setReportOpen(true)}>
            <Flag className="h-4 w-4" aria-hidden="true" />
            Report suspicious listing
          </Button>
        )}
      </div>

      {/* Recovery Milestone Strip */}
      <nav aria-label="Recovery milestone progress" className="surface-card rounded-2xl p-4 sm:p-5">
        <ol className="grid gap-4 sm:grid-cols-3">
          {recoverySteps.map((step) => {
            const isDone = step.state === 'done';
            const isActive = step.state === 'active';
            return (
              <li
                key={step.num}
                aria-current={isActive ? 'step' : undefined}
                className="flex items-start gap-3"
              >
                <span
                  className={`tabular-nums flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    isDone
                      ? 'bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]'
                      : isActive
                        ? 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {isDone ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : step.num}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--text-primary)]">{step.title}</p>
                  <p className="type-caption tabular-nums text-[var(--text-secondary)]">{step.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          <div className="surface-card overflow-hidden rounded-3xl">
            {item.photo_urls.length > 0 ? (
              <img
                src={item.photo_urls[activePhotoIdx] || item.photo_urls[0]}
                alt={item.title}
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                <CategoryIcon icon={item.category?.icon} className="h-14 w-14 opacity-60" />
                <span className="text-sm font-medium">No reference photo uploaded</span>
              </div>
            )}
          </div>
          {item.photo_urls.length > 1 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {item.photo_urls.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  aria-label={`View photo ${idx + 1}`}
                  aria-current={activePhotoIdx === idx ? 'true' : undefined}
                  className={`min-h-[44px] h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                    activePhotoIdx === idx
                      ? 'border-[var(--brand-navy)] opacity-100'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt={`Reference ${idx + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card rounded-3xl p-6 lg:col-span-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={item.status} mode="lost" />
              <span className="type-caption inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-3 py-1 font-semibold text-[var(--text-secondary)]">
                <CategoryIcon icon={item.category?.icon} className="h-3.5 w-3.5" />
                {item.category?.name}
              </span>
            </div>
            <span className="font-mono-code tabular-nums type-caption rounded-lg bg-[var(--bg-subtle)] px-3 py-1 font-semibold">
              {item.reference_code}
            </span>
          </div>

          <div>
            <h1 className="type-title text-[var(--text-primary)]">{item.title}</h1>
            <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-[var(--text-secondary)]">
              {item.description}
            </p>
          </div>

          <div className="surface-subtle rounded-2xl p-4 space-y-3 text-sm">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-navy)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Distinguishing Features</span>
                <p className="font-semibold text-[var(--text-primary)]">{item.distinguishing_features}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Approximate Date Lost</span>
                <p className="tabular-nums font-semibold text-[var(--text-primary)]">{item.lost_date}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Last Known Location</span>
                <p className="font-semibold text-[var(--text-primary)]">
                  {item.lost_location?.name}
                  {item.lost_location_detail ? ` — ${item.lost_location_detail}` : ''}
                </p>
              </div>
            </div>
            {item.reward_info && (
              <div className="flex items-start gap-3 border-t border-[var(--border-subtle)] pt-3">
                <Gift className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pending-fg)]" aria-hidden="true" />
                <div>
                  <span className="type-caption font-semibold text-[var(--text-muted)]">Appreciation / Reward Note</span>
                  <p className="font-medium text-[var(--text-primary)]">{item.reward_info}</p>
                </div>
              </div>
            )}
          </div>

          {item.status === 'returned' && (
            <div className="rounded-2xl border border-[var(--status-returned-fg)]/30 bg-[var(--status-returned-bg)] p-4 text-sm font-semibold text-[var(--status-returned-fg)]">
              <CheckCircle2 className="mr-2 inline h-4 w-4" aria-hidden="true" />
              This item has been marked as Recovered by the owner.
            </div>
          )}

          <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--btn-navy-bg)] text-sm font-bold text-white">
              {item.reporter.avatar_url ? (
                <img
                  src={item.reporter.avatar_url}
                  alt={item.reporter.full_name}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                item.reporter.full_name.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-[var(--text-primary)]">{item.reporter.full_name}</span>
                <VerifiedBadge isVerified={item.reporter.is_verified} role={item.reporter.role} />
              </div>
              <p className="text-sm text-[var(--text-muted)]">
                {item.reporter.department} • {item.reporter.year_or_role}
              </p>
            </div>
          </div>

          {!canManage && item.status !== 'returned' && item.status !== 'archived' && (
            <Button variant="primary" size="lg" loading={busy} onClick={handleContactOwner} className="w-full">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              I Found This — Contact Owner
            </Button>
          )}

          {canManage && (
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Link to={`/lost/${item.id}/edit`} className="ui-btn ui-btn-secondary">
                <Edit3 className="h-4 w-4" aria-hidden="true" />
                Edit Report
              </Link>
              {item.status !== 'returned' && (
                <Button variant="primary" disabled={busy} onClick={handleMarkRecovered}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Mark as Recovered
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={handleArchiveToggle}>
                <Archive className="h-4 w-4" aria-hidden="true" />
                {item.status === 'archived' ? 'Reopen' : 'Archive'}
              </Button>
              <Button variant="danger-outline" onClick={() => setDeleteConfirmOpen(true)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
            </div>
          )}
        </div>
      </div>

      <ModalDialog open={reportOpen} title="Report Listing to Campus Moderators" onClose={() => setReportOpen(false)}>
        <form onSubmit={handleSafetyReport} className="space-y-4">
          <div>
            <FieldLabel htmlFor="lost-rep-reason">Reason</FieldLabel>
            <select
              id="lost-rep-reason"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
              className="field-control"
            >
              <option value="fraudulent">Fraudulent or misleading</option>
              <option value="spam">Spam / duplicate</option>
              <option value="unsafe_exchange">Unsafe reward / exchange request</option>
              <option value="inappropriate_content">Inappropriate content</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="lost-rep-details" required>
              Details
            </FieldLabel>
            <textarea
              id="lost-rep-details"
              rows={3}
              required
              minLength={5}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              className="field-control min-h-[96px]"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Submit Report
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete Lost Item Report?"
        description="This permanently removes the lost item report from the platform."
        confirmLabel="Delete Report"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
