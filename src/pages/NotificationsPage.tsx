import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Primitives';

export function NotificationsPage() {
  const {
    categories,
    notifications,
    unreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const { showToast } = useToast();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState({
    found_item_alerts: true,
    message_alerts: true,
    claim_alerts: true,
    status_alerts: true,
    watched_category_ids: [] as string[],
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    api
      .getNotificationPreferences()
      .then((p) => {
        setPrefs({
          found_item_alerts: p.found_item_alerts,
          message_alerts: p.message_alerts,
          claim_alerts: p.claim_alerts,
          status_alerts: p.status_alerts,
          watched_category_ids: p.watched_category_ids || [],
        });
      })
      .catch(() => undefined);
  }, []);

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    try {
      await api.updateNotificationPreferences(prefs);
      showToast({ title: 'Notification preferences saved', tone: 'success' });
      setShowPrefs(false);
    } catch (err) {
      showToast({ title: 'Could not save preferences', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const toggleCategoryWatch = (catId: string) => {
    setPrefs((prev) => ({
      ...prev,
      watched_category_ids: prev.watched_category_ids.includes(catId)
        ? prev.watched_category_ids.filter((id) => id !== catId)
        : [...prev.watched_category_ids, catId],
    }));
  };

  const visible = filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Notifications</h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            Real-time and offline-persisted alerts for newly found campus items, claims, and messages.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setShowPrefs((v) => !v)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Preferences
          </Button>
          {unreadNotifications > 0 && (
            <Button variant="primary" onClick={() => void markAllNotificationsRead()}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark all read ({unreadNotifications})
            </Button>
          )}
        </div>
      </div>

      {/* Notification Preferences Panel */}
      {showPrefs && (
        <section className="surface-card rounded-3xl p-6 space-y-5">
          <h2 className="text-xl font-bold">Notification Preferences</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              {
                key: 'found_item_alerts' as const,
                label: 'New Found Item Alerts',
                desc: 'Notify me when someone reports a found item on campus.',
              },
              {
                key: 'message_alerts' as const,
                label: 'Private Chat Messages',
                desc: 'Notify me when someone sends a message in an item thread.',
              },
              {
                key: 'claim_alerts' as const,
                label: 'Ownership Claims & Verification',
                desc: 'Alerts for claim requests, verification questions, and approvals.',
              },
              {
                key: 'status_alerts' as const,
                label: 'Item Status & Return Updates',
                desc: 'Alerts when an item you claimed is marked Returned or updated.',
              },
            ].map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-4"
              >
                <input
                  type="checkbox"
                  checked={prefs[item.key]}
                  onChange={(e) => setPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                  className="mt-1 h-4 w-4 accent-[var(--brand-teal)]"
                />
                <div>
                  <span className="block text-sm font-bold text-[var(--text-primary)]">{item.label}</span>
                  <span className="mt-0.5 block text-sm text-[var(--text-secondary)]">{item.desc}</span>
                </div>
              </label>
            ))}
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-4">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Category Filter for Found Item Alerts (leave all unchecked to receive alerts for every category)
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = prefs.watched_category_ids.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategoryWatch(cat.id)}
                    className={`ui-btn ${active ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowPrefs(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={savingPrefs} onClick={handleSavePrefs}>
              Save Preferences
            </Button>
          </div>
        </section>
      )}

      {/* Filter Pills */}
      <div className="inline-flex gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold ${
            filter === 'all'
              ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold ${
            filter === 'unread'
              ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Unread ({unreadNotifications})
        </button>
      </div>

      {/* Notification List */}
      <div className="space-y-4">
        {visible.length === 0 ? (
          <div className="surface-card rounded-2xl p-10 text-center">
            <Bell className="mx-auto h-10 w-10 text-[var(--text-muted)] opacity-55" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-bold">No notifications to display</h2>
            <p className="mt-1 text-base text-[var(--text-secondary)]">
              You will be notified whenever a new Found Item is reported or someone messages you.
            </p>
          </div>
        ) : (
          visible.map((n) => (
            <article
              key={n.id}
              className={`surface-card flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between ${
                n.is_read ? '' : 'border-l-4 border-l-[var(--brand-teal)] bg-[var(--brand-teal-soft)]/30'
              }`}
            >
              <div className="flex items-start gap-4 min-w-0">
                {n.item_photo_url ? (
                  <img
                    src={n.item_photo_url}
                    alt={n.item_title || n.title}
                    className="h-16 w-20 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--brand-teal)]">
                    <Bell className="h-6 w-6" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">{n.title}</h2>
                    {!n.is_read && (
                      <span className="rounded-full bg-[var(--btn-primary-bg)] px-2.5 py-0.5 text-xs font-bold text-[var(--btn-primary-fg)]">
                        New
                      </span>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{n.message}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Link
                  to={n.action_url}
                  onClick={() => {
                    if (!n.is_read) void markNotificationRead(n.id);
                  }}
                  className="ui-btn ui-btn-primary"
                >
                  View Item
                </Link>
                {!n.is_read && (
                  <Button variant="secondary" onClick={() => void markNotificationRead(n.id)}>
                    Mark read
                  </Button>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
