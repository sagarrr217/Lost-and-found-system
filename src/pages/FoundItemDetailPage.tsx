import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Flag,
  Lock,
  MapPin,
  MessageSquare,
  PackageCheck,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon, ClaimStatusBadge, StatusBadge, VerifiedBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalDialog } from '../components/ModalDialog';
import { Button, FieldLabel } from '../components/ui/Primitives';
import type { FoundItem, ItemClaim, ReportReason } from '../types/domain';

export function FoundItemDetailPage() {
  const { id } = useParams();
  const { user, isAdmin, refreshConversations } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [item, setItem] = useState<FoundItem | null>(null);
  const [claims, setClaims] = useState<ItemClaim[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [proofDetails, setProofDetails] = useState('');
  const [claimantNote, setClaimantNote] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const [questionModalClaim, setQuestionModalClaim] = useState<ItemClaim | null>(null);
  const [questionText, setQuestionText] = useState('');

  const [answerClaim, setAnswerClaim] = useState<ItemClaim | null>(null);
  const [answerText, setAnswerText] = useState('');

  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnNote, setReturnNote] = useState('');
  const [returnToUserId, setReturnToUserId] = useState('');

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
      const found = await api.getFoundItem(id);
      setItem(found);
      if (user) {
        const cls = await api.getClaimsForFoundItem(id);
        setClaims(cls);
      } else {
        setClaims([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load found item.');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="skeleton h-8 w-40" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="skeleton aspect-[4/3] lg:col-span-6" />
          <div className="skeleton h-96 lg:col-span-6" />
        </div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="mx-auto max-w-xl surface-card rounded-2xl p-8 text-center">
        <h1 className="type-title text-[var(--text-primary)]">Item not found</h1>
        <p className="mt-2 text-base text-[var(--text-secondary)]">
          {error || 'This report may have been removed.'}
        </p>
        <Link to="/found" className="ui-btn ui-btn-primary mt-5">
          Back to Found Items
        </Link>
      </div>
    );
  }

  const isOwner = user?.id === item.reporter_id;
  const canManage = isOwner || isAdmin;
  const myActiveClaim = claims.find(
    (c) => c.claimant_id === user?.id && ['pending', 'needs_info', 'approved'].includes(c.status)
  );
  const myLatestClaim = claims.find((c) => c.claimant_id === user?.id);

  const custodySteps = [
    {
      num: '1',
      title: 'Logged Found',
      detail: item.found_date,
      state: 'done' as const,
    },
    {
      num: '2',
      title: 'Claim Verification',
      detail:
        item.status === 'returned'
          ? 'Ownership confirmed'
          : item.status === 'claim_pending'
            ? 'Review in progress'
            : item.status === 'archived'
              ? 'Archived without claim'
              : 'Open for claims',
      state:
        item.status === 'returned'
          ? ('done' as const)
          : item.status === 'claim_pending'
            ? ('active' as const)
            : ('upcoming' as const),
    },
    {
      num: '3',
      title: item.status === 'archived' ? 'Archived' : 'Returned to Owner',
      detail:
        item.status === 'returned'
          ? item.returned_at
            ? `Returned ${item.returned_at.slice(0, 10)}`
            : 'Handover complete'
          : item.status === 'archived'
            ? 'Closed by reporter'
            : 'Pending handover',
      state: item.status === 'returned' ? ('done' as const) : item.status === 'archived' ? ('active' as const) : ('upcoming' as const),
    },
  ];

  const handleOpenChat = async (targetUserId?: string) => {
    if (!user) {
      showToast({ title: 'Sign in required', description: 'Sign in to message the finder.', tone: 'info' });
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const conv = await api.openConversation({ item_type: 'found', item_id: item.id, target_user_id: targetUserId });
      await refreshConversations();
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      showToast({ title: 'Could not open chat', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setSubmittingClaim(true);
    try {
      await api.submitClaim({
        found_item_id: item.id,
        proof_details: proofDetails,
        claimant_note: claimantNote || null,
      });
      setClaimModalOpen(false);
      setProofDetails('');
      setClaimantNote('');
      showToast({
        title: 'Claim submitted privately',
        description: 'The finder will review your identifying details and respond.',
        tone: 'success',
      });
      await loadData();
    } catch (err) {
      showToast({ title: 'Claim failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleClaimAction = async (
    claimId: string,
    payload: {
      action: 'approve' | 'reject' | 'request_info' | 'answer_question' | 'withdraw';
      verification_question?: string;
      verification_answer?: string;
      reviewer_note?: string;
    }
  ) => {
    setBusy(true);
    try {
      const updated = await api.updateClaim(claimId, payload);
      showToast({ title: 'Claim updated', tone: 'success' });
      setQuestionModalClaim(null);
      setQuestionText('');
      setAnswerClaim(null);
      setAnswerText('');
      await loadData();
      if (payload.action === 'approve' && updated.conversation_id) {
        await refreshConversations();
      }
    } catch (err) {
      showToast({ title: 'Update failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkReturned = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.updateFoundItem(item.id, {
        status: 'returned',
        returned_to_user_id: returnToUserId || null,
        returned_note: returnNote.trim() || 'Item successfully collected by owner.',
      });
      setReturnModalOpen(false);
      showToast({
        title: 'Marked as Returned',
        description: 'This item has moved out of active feeds while preserving its record.',
        tone: 'success',
      });
      await loadData();
    } catch (err) {
      showToast({ title: 'Action failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    setBusy(true);
    try {
      const nextStatus = item.status === 'archived' ? 'available' : 'archived';
      await api.updateFoundItem(item.id, { status: nextStatus });
      showToast({ title: nextStatus === 'archived' ? 'Report archived' : 'Report reopened', tone: 'success' });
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
      await api.deleteFoundItem(item.id);
      showToast({ title: 'Found report deleted', tone: 'success' });
      navigate('/found');
    } catch (err) {
      showToast({ title: 'Delete failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
      setDeleteConfirmOpen(false);
    }
  };

  const handleSafetyReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const res = await api.submitModerationReport({
        target_type: 'found_item',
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
          to="/found"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Found Items
        </Link>

        {!isOwner && user && (
          <Button variant="danger-outline" onClick={() => setReportOpen(true)}>
            <Flag className="h-4 w-4" aria-hidden="true" />
            Report suspicious listing
          </Button>
        )}
      </div>

      {/* Chain-of-Custody Stepper */}
      <nav aria-label="Chain of custody progress" className="surface-card rounded-2xl p-4 sm:p-5">
        <ol className="grid gap-4 sm:grid-cols-3">
          {custodySteps.map((step) => {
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
                        ? 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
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
        {/* Photo Gallery */}
        <div className="space-y-3 lg:col-span-6">
          <div className="surface-card overflow-hidden rounded-3xl">
            <img
              src={item.photo_urls[activePhotoIdx] || item.photo_urls[0]}
              alt={item.title}
              className="aspect-[4/3] w-full object-cover"
            />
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
                      ? 'border-[var(--brand-teal)] opacity-100'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={url} alt={`Thumbnail ${idx + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details Panel */}
        <div className="surface-card rounded-3xl p-6 lg:col-span-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={item.status} mode="found" />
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

          {/* Private Verification Vault */}
          {(item.category?.is_sensitive || item.has_private_verification) && (
            <section
              aria-label="Private Verification Vault"
              className="rounded-2xl border border-[var(--status-pending-fg)]/30 bg-[var(--status-pending-bg)] p-4 text-sm"
            >
              <div className="flex items-center gap-2 font-bold text-[var(--status-pending-fg)]">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Private Verification Vault</span>
              </div>
              {item.private_verification_details ? (
                <p className="mt-1.5 text-[var(--text-primary)]">
                  <strong>Hidden details (only visible to you &amp; admins):</strong> {item.private_verification_details}
                </p>
              ) : (
                <p className="mt-1.5 text-[var(--text-secondary)]">
                  Sensitive identifying details are withheld publicly so the finder can verify the true owner via Claim
                  This Item.
                </p>
              )}
            </section>
          )}

          {/* Metadata & Collection Box */}
          <div className="surface-subtle space-y-3 rounded-2xl p-4 text-sm">
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Date Found</span>
                <p className="tabular-nums font-semibold text-[var(--text-primary)]">{item.found_date}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Found Location</span>
                <p className="font-semibold text-[var(--text-primary)]">
                  {item.found_location?.name}
                  {item.found_location_detail ? ` — ${item.found_location_detail}` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-teal)]" aria-hidden="true" />
              <div>
                <span className="type-caption font-semibold text-[var(--text-muted)]">Current Collection Location</span>
                <p className="font-bold text-[var(--text-primary)]">{item.current_keeping_location}</p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{item.collection_instructions}</p>
              </div>
            </div>
            {item.collection_availability && (
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <div>
                  <span className="type-caption font-semibold text-[var(--text-muted)]">Collection Timing</span>
                  <p className="font-medium text-[var(--text-primary)]">{item.collection_availability}</p>
                </div>
              </div>
            )}
          </div>

          {item.status === 'returned' && (
            <div className="rounded-2xl border border-[var(--status-returned-fg)]/30 bg-[var(--status-returned-bg)] p-4 text-sm text-[var(--status-returned-fg)]">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Successfully Returned
              </div>
              {item.returned_note && <p className="mt-1">{item.returned_note}</p>}
            </div>
          )}

          {/* Finder Info */}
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
            <div className="flex flex-wrap gap-3 pt-1">
              <Button variant="secondary" size="lg" loading={busy} onClick={() => void handleOpenChat()} className="flex-1">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Contact Finder
              </Button>

              {!myActiveClaim ? (
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => {
                    if (!user) {
                      navigate('/login');
                      return;
                    }
                    setClaimModalOpen(true);
                  }}
                  className="flex-1"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Claim This Item
                </Button>
              ) : (
                <div className="flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--brand-teal-soft)] px-4 py-2 text-sm font-semibold text-[var(--brand-teal)]">
                  <ClaimStatusBadge status={myActiveClaim.status} />
                  <span>Claim Active</span>
                </div>
              )}
            </div>
          )}

          {canManage && (
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Link to={`/found/${item.id}/edit`} className="ui-btn ui-btn-secondary">
                <Edit3 className="h-4 w-4" aria-hidden="true" />
                Edit Report
              </Link>
              {item.status !== 'returned' && (
                <Button variant="primary" onClick={() => setReturnModalOpen(true)}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Mark as Returned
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

      {/* Claimant's Own Claim Card */}
      {!canManage && myLatestClaim && (
        <section className="surface-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="type-headline text-[var(--text-primary)]">Your Ownership Claim</h2>
            <ClaimStatusBadge status={myLatestClaim.status} />
          </div>
          <p className="text-base text-[var(--text-secondary)]">
            <strong>Proof submitted:</strong> {myLatestClaim.proof_details}
          </p>
          {myLatestClaim.verification_question && (
            <div className="rounded-2xl border border-[var(--status-info-fg)]/25 bg-[var(--status-info-bg)] p-4 text-sm text-[var(--status-info-fg)]">
              <p className="font-bold">Verification question from finder:</p>
              <p className="mt-1">{myLatestClaim.verification_question}</p>
              {myLatestClaim.verification_answer ? (
                <p className="mt-2 font-semibold">
                  Your answer: {myLatestClaim.verification_answer}
                </p>
              ) : (
                <Button variant="navy" onClick={() => setAnswerClaim(myLatestClaim)} className="mt-3">
                  Reply to Question
                </Button>
              )}
            </div>
          )}
          {myLatestClaim.reviewer_note && (
            <p className="text-sm text-[var(--text-secondary)]">
              <strong>Finder note:</strong> {myLatestClaim.reviewer_note}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            {myLatestClaim.conversation_id && (
              <Link to={`/messages/${myLatestClaim.conversation_id}`} className="ui-btn ui-btn-primary">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Open Collection Chat
              </Link>
            )}
            {(myLatestClaim.status === 'pending' || myLatestClaim.status === 'needs_info') && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void handleClaimAction(myLatestClaim.id, { action: 'withdraw' })}
              >
                Withdraw Claim
              </Button>
            )}
          </div>
        </section>
      )}

      {/* Finder / Admin Claim Review Section */}
      {canManage && (
        <section className="surface-card rounded-3xl p-6 space-y-4">
          <div>
            <h2 className="type-headline tabular-nums text-[var(--text-primary)]">Ownership Claims ({claims.length})</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Review private verification details submitted by claimants before handing over the item.
            </p>
          </div>

          {claims.length === 0 ? (
            <p className="surface-subtle rounded-2xl p-6 text-center text-sm text-[var(--text-muted)]">
              No ownership claims submitted yet.
            </p>
          ) : (
            <div className="space-y-4">
              {claims.map((claim) => (
                <div
                  key={claim.id}
                  className="surface-subtle rounded-2xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-[var(--text-primary)]">{claim.claimant.full_name}</span>
                      <VerifiedBadge isVerified={claim.claimant.is_verified} role={claim.claimant.role} />
                      <span className="text-sm text-[var(--text-muted)]">{claim.claimant.department}</span>
                    </div>
                    <ClaimStatusBadge status={claim.status} />
                  </div>

                  <div className="surface-grouped rounded-xl p-4 text-sm">
                    <p className="type-caption font-semibold text-[var(--text-muted)]">Private Proof Details</p>
                    <p className="mt-1 text-base text-[var(--text-primary)]">{claim.proof_details}</p>
                    {claim.claimant_note && (
                      <p className="mt-2 text-sm text-[var(--text-secondary)]">Note: {claim.claimant_note}</p>
                    )}
                  </div>

                  {claim.verification_question && (
                    <div className="rounded-xl bg-[var(--status-info-bg)] p-4 text-sm text-[var(--status-info-fg)]">
                      <p className="font-semibold">Question asked: {claim.verification_question}</p>
                      <p className="mt-1">
                        Answer: {claim.verification_answer || 'Waiting for claimant response...'}
                      </p>
                    </div>
                  )}

                  {item.status !== 'returned' && (claim.status === 'pending' || claim.status === 'needs_info') && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        variant="primary"
                        disabled={busy}
                        onClick={() => void handleClaimAction(claim.id, { action: 'approve' })}
                      >
                        Accept Claim &amp; Open Chat
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => setQuestionModalClaim(claim)}>
                        Ask Verification Question
                      </Button>
                      <Button
                        variant="danger-outline"
                        disabled={busy}
                        onClick={() =>
                          void handleClaimAction(claim.id, {
                            action: 'reject',
                            reviewer_note: 'Details did not match our verification records.',
                          })
                        }
                      >
                        Reject
                      </Button>
                    </div>
                  )}

                  {claim.status === 'approved' && (
                    <Button variant="primary" onClick={() => void handleOpenChat(claim.claimant_id)}>
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      Message Claimant
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Submit Claim Modal */}
      <ModalDialog
        open={claimModalOpen}
        title="Claim This Found Item"
        subtitle="Your verification details are sent privately to the finder and never displayed publicly."
        onClose={() => setClaimModalOpen(false)}
      >
        <form onSubmit={handleSubmitClaim} className="space-y-4">
          <div>
            <FieldLabel htmlFor="claim-proof" required>
              Identifying Proof Details
            </FieldLabel>
            <textarea
              id="claim-proof"
              rows={3}
              required
              minLength={8}
              autoFocus
              placeholder="Describe unique marks, contents, serial suffix, sticker, or wallpaper..."
              value={proofDetails}
              onChange={(e) => setProofDetails(e.target.value)}
              className="field-control min-h-[104px]"
            />
          </div>
          <div>
            <FieldLabel htmlFor="claim-note">Additional Note (Optional)</FieldLabel>
            <input
              id="claim-note"
              type="text"
              placeholder="When/where you think you dropped it..."
              value={claimantNote}
              onChange={(e) => setClaimantNote(e.target.value)}
              className="field-control"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setClaimModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submittingClaim}>
              Send Private Claim
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Ask Verification Question Modal */}
      <ModalDialog
        open={Boolean(questionModalClaim)}
        title="Ask Verification Question"
        subtitle="Request extra confirmation from the claimant before approving pickup."
        onClose={() => setQuestionModalClaim(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (questionModalClaim) {
              void handleClaimAction(questionModalClaim.id, {
                action: 'request_info',
                verification_question: questionText,
              });
            }
          }}
          className="space-y-4"
        >
          <div>
            <FieldLabel htmlFor="verify-q" required>
              Verification Question
            </FieldLabel>
            <input
              id="verify-q"
              type="text"
              required
              minLength={5}
              autoFocus
              placeholder="e.g. What color sticker is inside the carrying pouch?"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              className="field-control"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setQuestionModalClaim(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Send Question
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Answer Question Modal */}
      <ModalDialog
        open={Boolean(answerClaim)}
        title="Reply to Verification Question"
        onClose={() => setAnswerClaim(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (answerClaim) {
              void handleClaimAction(answerClaim.id, {
                action: 'answer_question',
                verification_answer: answerText,
              });
            }
          }}
          className="space-y-4"
        >
          <p className="text-base font-medium text-[var(--text-primary)]">{answerClaim?.verification_question}</p>
          <div>
            <FieldLabel htmlFor="verify-a" required>
              Your Answer
            </FieldLabel>
            <input
              id="verify-a"
              type="text"
              required
              minLength={2}
              autoFocus
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              className="field-control"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAnswerClaim(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Submit Answer
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Mark as Returned Modal */}
      <ModalDialog
        open={returnModalOpen}
        title="Mark Item as Returned"
        subtitle="This records the handover, removes the item from active feeds, and stops unnecessary alerts."
        onClose={() => setReturnModalOpen(false)}
      >
        <form onSubmit={handleMarkReturned} className="space-y-4">
          {claims.length > 0 && (
            <div>
              <FieldLabel htmlFor="ret-claimant">Collected By (Optional)</FieldLabel>
              <select
                id="ret-claimant"
                value={returnToUserId}
                onChange={(e) => setReturnToUserId(e.target.value)}
                className="field-control"
              >
                <option value="">Select verified claimant or desk handover</option>
                {claims.map((c) => (
                  <option key={c.id} value={c.claimant_id}>
                    {c.claimant.full_name} ({c.status})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <FieldLabel htmlFor="ret-note">Return Confirmation Note</FieldLabel>
            <input
              id="ret-note"
              type="text"
              placeholder="e.g. Verified student ID and handed over at Library Desk."
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              className="field-control"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setReturnModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Confirm Returned
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Report Suspicious Listing Modal */}
      <ModalDialog
        open={reportOpen}
        title="Report Listing to Campus Moderators"
        onClose={() => setReportOpen(false)}
      >
        <form onSubmit={handleSafetyReport} className="space-y-4">
          <div>
            <FieldLabel htmlFor="rep-reason">Reason</FieldLabel>
            <select
              id="rep-reason"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
              className="field-control"
            >
              <option value="fraudulent">Fraudulent or misleading listing</option>
              <option value="spam">Spam / duplicate</option>
              <option value="inappropriate_content">Inappropriate content</option>
              <option value="unsafe_exchange">Unsafe exchange behavior</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="rep-details" required>
              Details
            </FieldLabel>
            <textarea
              id="rep-details"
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
        title="Delete Found Item Report?"
        description="This permanently deletes the report and any associated claim requests. Mark the item as Returned instead if it was handed back to its owner."
        confirmLabel="Delete Report"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
