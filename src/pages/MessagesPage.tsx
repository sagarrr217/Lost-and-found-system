import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  ExternalLink,
  Flag,
  MapPin,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatusBadge, VerifiedBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalDialog } from '../components/ModalDialog';
import { Button, FieldLabel } from '../components/ui/Primitives';
import type { ChatMessage, Conversation, ReportReason } from '../types/domain';

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function MessagesPage() {
  const { conversationId } = useParams();
  const { user, conversations, refreshConversations, onRealtimeMessage } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [colLocation, setColLocation] = useState('');
  const [colAvailability, setColAvailability] = useState('');
  const [colInstructions, setColInstructions] = useState('');

  const [blockConfirmOpen, setBlockConfirmOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const messagesListRef = useRef<HTMLDivElement>(null);

  const loadConversation = useCallback(
    async (convId: string) => {
      setLoadingThread(true);
      try {
        const res = await api.getConversationMessages(convId, true);
        setActiveConv(res.conversation);
        setMessages(res.messages);
        if (res.conversation.item_summary?.collection_location) {
          setColLocation(res.conversation.item_summary.collection_location);
        }
        await refreshConversations();
      } catch (err) {
        showToast({ title: 'Could not load chat', description: err instanceof Error ? err.message : '', tone: 'error' });
      } finally {
        setLoadingThread(false);
      }
    },
    [refreshConversations, showToast]
  );

  useEffect(() => {
    if (conversationId) {
      void loadConversation(conversationId);
    } else {
      setActiveConv(null);
      setMessages([]);
    }
  }, [conversationId, loadConversation]);

  useEffect(() => {
    return onRealtimeMessage((msg) => {
      if (msg.conversation_id === conversationId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_id !== user?.id) {
          void api.markConversationRead(msg.conversation_id).then(() => refreshConversations());
        }
      }
    });
  }, [conversationId, onRealtimeMessage, refreshConversations, user?.id]);

  useEffect(() => {
    const el = messagesListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!conversationId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const msg = await api.sendMessage(conversationId, { body: draft.trim(), message_type: 'text' });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft('');
      await refreshConversations();
    } catch (err) {
      showToast({ title: 'Message failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSending(false);
    }
  };

  const handleShareCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversationId || !colLocation.trim()) return;
    setBusy(true);
    try {
      const summaryText = `Collection details shared: ${colLocation.trim()}${
        colAvailability.trim() ? ` (${colAvailability.trim()})` : ''
      }`;
      const msg = await api.sendMessage(conversationId, {
        body: summaryText,
        message_type: 'collection_details',
        metadata: {
          keeping_location: colLocation.trim(),
          availability: colAvailability.trim() || undefined,
          instructions: colInstructions.trim() || undefined,
        },
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setCollectionModalOpen(false);
      setColInstructions('');
      showToast({ title: 'Collection details shared', tone: 'success' });
      await refreshConversations();
    } catch (err) {
      showToast({ title: 'Failed to share', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!activeConv) return;
    setBusy(true);
    try {
      const unblock = activeConv.blocked_by_user_id === user?.id;
      const updated = await api.toggleBlockConversation(activeConv.id, unblock);
      setActiveConv(updated);
      setBlockConfirmOpen(false);
      showToast({
        title: unblock ? 'User unblocked' : 'User blocked',
        description: unblock ? 'Messaging has been restored.' : 'This conversation can no longer receive messages.',
        tone: 'info',
      });
      await refreshConversations();
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleReportChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv) return;
    setBusy(true);
    try {
      const res = await api.submitModerationReport({
        target_type: 'conversation',
        target_id: activeConv.id,
        reason: reportReason,
        details: reportDetails,
      });
      setReportOpen(false);
      setReportDetails('');
      showToast({ title: 'Chat reported', description: res.message, tone: 'success' });
    } catch (err) {
      showToast({ title: 'Report failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="type-display text-[var(--text-primary)]">Messages</h1>
        <p className="mt-1 text-base text-[var(--text-secondary)]">
          Private, item-linked messaging. Personal email addresses and phone numbers stay hidden.
        </p>
      </div>

      <div className="surface-card grid h-[calc(100dvh-15rem)] min-h-[540px] overflow-hidden rounded-3xl lg:grid-cols-12">
        {/* Conversation List */}
        <aside
          aria-label="Conversation threads"
          className={`flex min-w-0 flex-col border-r border-[var(--border-subtle)] lg:col-span-4 ${
            conversationId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="tabular-nums border-b border-[var(--border-subtle)] px-5 py-4 text-sm font-bold text-[var(--text-primary)]">
            Conversations ({conversations.length})
          </div>
          <div className="flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
            {conversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                <MessageSquare className="mx-auto mb-3 h-8 w-8 opacity-50" aria-hidden="true" />
                No conversations yet. Click <strong>Contact</strong> on any item to start messaging safely.
              </div>
            ) : (
              conversations.map((c) => {
                const selected = c.id === conversationId;
                return (
                  <Link
                    key={c.id}
                    to={`/messages/${c.id}`}
                    className={`flex min-h-[72px] items-start gap-3 p-4 transition hover:bg-[var(--bg-subtle)]/70 ${
                      selected ? 'bg-[var(--brand-teal-soft)]/55' : ''
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--btn-navy-bg)] text-sm font-bold text-white">
                      {c.other_participant.avatar_url ? (
                        <img
                          src={c.other_participant.avatar_url}
                          alt={c.other_participant.full_name}
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        c.other_participant.full_name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                            {c.other_participant.full_name}
                          </span>
                          <VerifiedBadge isVerified={c.other_participant.is_verified} compact />
                        </div>
                        <span className="type-caption tabular-nums shrink-0 text-[var(--text-muted)]">
                          {formatTime(c.last_message_at)}
                        </span>
                      </div>
                      {c.item_summary && (
                        <p className="type-caption mt-0.5 truncate font-semibold text-[var(--brand-teal)]">
                          {c.item_summary.title}
                        </p>
                      )}
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="truncate text-sm text-[var(--text-secondary)]">
                          {c.last_message_preview || 'No messages yet'}
                        </p>
                        {c.unread_count > 0 && (
                          <span className="tabular-nums type-caption shrink-0 rounded-full bg-[var(--btn-primary-bg)] px-2 py-0.5 font-bold text-[var(--btn-primary-fg)]">
                            {c.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section
          aria-label="Active conversation"
          className={`flex min-w-0 min-h-0 flex-col lg:col-span-8 ${
            conversationId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!conversationId ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
              <MessageSquare className="h-12 w-12 opacity-40" aria-hidden="true" />
              <p className="type-headline mt-3 text-[var(--text-primary)]">Select a conversation</p>
              <p className="mt-1 max-w-sm text-sm text-[var(--text-secondary)]">
                Choose a thread on the left to coordinate item verification and safe on-campus collection.
              </p>
            </div>
          ) : loadingThread || !activeConv ? (
            <div className="flex-1 p-6 space-y-4">
              <div className="skeleton h-16 w-full" />
              <div className="skeleton h-12 w-2/3" />
              <div className="skeleton ml-auto h-12 w-1/2" />
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => navigate('/messages')}
                      aria-label="Back to conversations"
                      className="ui-icon-btn lg:hidden"
                    >
                      <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-[var(--text-primary)]">
                          {activeConv.other_participant.full_name}
                        </span>
                        <VerifiedBadge
                          isVerified={activeConv.other_participant.is_verified}
                          role={activeConv.other_participant.role}
                        />
                      </div>
                      <p className="truncate text-sm text-[var(--text-muted)]">
                        {activeConv.other_participant.department} • {activeConv.other_participant.year_or_role}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setCollectionModalOpen(true)}
                      disabled={activeConv.is_blocked_between_users}
                    >
                      <MapPin className="h-4 w-4 text-[var(--brand-teal)]" aria-hidden="true" />
                      Share Collection Details
                    </Button>
                    <Button variant="secondary" onClick={() => setBlockConfirmOpen(true)}>
                      <Ban className="h-4 w-4" aria-hidden="true" />
                      {activeConv.blocked_by_user_id === user?.id ? 'Unblock' : 'Block'}
                    </Button>
                    <Button variant="danger-outline" onClick={() => setReportOpen(true)}>
                      <Flag className="h-4 w-4" aria-hidden="true" />
                      Report
                    </Button>
                  </div>
                </div>

                {activeConv.item_summary && (
                  <div className="surface-subtle flex items-center justify-between gap-3 rounded-xl px-3 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {activeConv.item_summary.photo_url && (
                        <img
                          src={activeConv.item_summary.photo_url}
                          alt={activeConv.item_summary.title}
                          className="h-11 w-14 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                            {activeConv.item_summary.title}
                          </span>
                          <StatusBadge status={activeConv.item_summary.status} mode={activeConv.item_type} />
                        </div>
                        <p className="type-caption tabular-nums truncate text-[var(--text-secondary)]">
                          {activeConv.item_summary.reference_code} • {activeConv.item_summary.location_name}
                          {activeConv.item_summary.collection_location
                            ? ` • Pickup: ${activeConv.item_summary.collection_location}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <Link
                      to={`/${activeConv.item_type}/${activeConv.item_summary.id}`}
                      className="ui-btn ui-btn-secondary shrink-0"
                    >
                      View Item
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Messages Feed */}
              <div ref={messagesListRef} className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                <div className="surface-subtle type-caption mx-auto max-w-md rounded-xl px-4 py-2 text-center font-medium text-[var(--text-secondary)]">
                  Keep exchanges safe: arrange handovers at staffed campus desks during daylight hours.
                </div>

                {messages.map((m) => {
                  const mine = m.sender_id === user?.id;
                  if (m.message_type === 'system') {
                    return (
                      <div key={m.id} className="type-caption py-1 text-center font-semibold text-[var(--text-muted)]">
                        {m.body}
                      </div>
                    );
                  }
                  if (m.message_type === 'collection_details' && m.metadata) {
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className="max-w-sm rounded-2xl border border-[var(--brand-teal)]/35 bg-[var(--brand-teal-soft)] p-4 text-sm text-[var(--text-primary)]">
                          <div className="flex items-center gap-2 font-bold text-[var(--brand-teal)]">
                            <MapPin className="h-4 w-4" aria-hidden="true" />
                            Collection Details Pass
                          </div>
                          <p className="mt-2">
                            <strong>Location:</strong> {m.metadata.keeping_location}
                          </p>
                          {m.metadata.availability && (
                            <p className="mt-1">
                              <strong>Timing:</strong> {m.metadata.availability}
                            </p>
                          )}
                          {m.metadata.instructions && (
                            <p className="mt-1">
                              <strong>Instructions:</strong> {m.metadata.instructions}
                            </p>
                          )}
                          <span className="type-caption tabular-nums mt-2 block text-[var(--text-muted)]">
                            {formatTime(m.created_at)}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-3 text-base shadow-xs ${
                          mine
                            ? 'rounded-br-sm bg-[var(--btn-navy-bg)] text-white'
                            : 'surface-subtle rounded-bl-sm text-[var(--text-primary)]'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <div
                          className={`type-caption tabular-nums mt-1.5 flex items-center justify-end gap-1.5 ${
                            mine ? 'text-white/85' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          <span>{formatTime(m.created_at)}</span>
                          {mine && <span>{m.is_read ? '• Read' : '• Sent'}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeConv.is_blocked_between_users ? (
                <div className="border-t border-[var(--border-subtle)] bg-[var(--status-lost-bg)] px-4 py-3 text-center text-sm font-semibold text-[var(--status-lost-fg)]">
                  <ShieldAlert className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                  Messaging is disabled because this user or conversation is blocked.
                </div>
              ) : (
                <form
                  onSubmit={handleSend}
                  className="flex items-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4"
                >
                  <label htmlFor="chat-input" className="sr-only">
                    Write a message
                  </label>
                  <textarea
                    id="chat-input"
                    rows={1}
                    placeholder="Write a message about pickup or item verification..."
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (!e.nativeEvent.isComposing && e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    className="field-control max-h-28 min-h-[48px] flex-1 resize-none"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    loading={sending}
                    disabled={!draft.trim()}
                    aria-label="Send message"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Send</span>
                  </Button>
                </form>
              )}
            </>
          )}
        </section>
      </div>

      {/* Share Collection Details Modal */}
      <ModalDialog
        open={collectionModalOpen}
        title="Share Campus Collection Details"
        subtitle="Send a clear pickup card inside this chat."
        onClose={() => setCollectionModalOpen(false)}
      >
        <form onSubmit={handleShareCollection} className="space-y-4">
          <div>
            <FieldLabel htmlFor="col-loc" required>
              Campus Pickup Location
            </FieldLabel>
            <input
              id="col-loc"
              type="text"
              required
              autoFocus
              placeholder="e.g. Main Library Reception Desk"
              value={colLocation}
              onChange={(e) => setColLocation(e.target.value)}
              className="field-control"
            />
          </div>
          <div>
            <FieldLabel htmlFor="col-time">Availability / Timing</FieldLabel>
            <input
              id="col-time"
              type="text"
              placeholder="e.g. Today 2:00 PM – 5:00 PM"
              value={colAvailability}
              onChange={(e) => setColAvailability(e.target.value)}
              className="field-control"
            />
          </div>
          <div>
            <FieldLabel htmlFor="col-inst">Additional Instructions</FieldLabel>
            <input
              id="col-inst"
              type="text"
              placeholder="e.g. Bring your Student ID card"
              value={colInstructions}
              onChange={(e) => setColInstructions(e.target.value)}
              className="field-control"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setCollectionModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Share Card
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Report Chat Modal */}
      <ModalDialog open={reportOpen} title="Report Conversation or User" onClose={() => setReportOpen(false)}>
        <form onSubmit={handleReportChat} className="space-y-4">
          <div>
            <FieldLabel htmlFor="chat-rep-reason">Reason</FieldLabel>
            <select
              id="chat-rep-reason"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
              className="field-control"
            >
              <option value="harassment">Harassment or abusive messages</option>
              <option value="fraudulent">False ownership claim / scam</option>
              <option value="unsafe_exchange">Unsafe off-campus meetup request</option>
              <option value="spam">Spam</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="chat-rep-details" required>
              Details
            </FieldLabel>
            <textarea
              id="chat-rep-details"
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
        open={blockConfirmOpen}
        title={activeConv?.blocked_by_user_id === user?.id ? 'Unblock User?' : 'Block User in Chat?'}
        description={
          activeConv?.blocked_by_user_id === user?.id
            ? 'Unblocking allows both participants to exchange messages again.'
            : 'Blocking prevents this user from sending you messages across any item thread.'
        }
        confirmLabel={activeConv?.blocked_by_user_id === user?.id ? 'Unblock' : 'Block User'}
        destructive={activeConv?.blocked_by_user_id !== user?.id}
        busy={busy}
        onConfirm={handleToggleBlock}
        onCancel={() => setBlockConfirmOpen(false)}
      />
    </div>
  );
}
