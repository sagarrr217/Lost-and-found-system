import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  FolderCog,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { StatusBadge, VerifiedBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button, FieldLabel, SegmentedControl, SwitchToggle } from '../components/ui/Primitives';
import type {
  AdminAnalytics,
  Announcement,
  CampusLocation,
  Category,
  FoundItem,
  LostItem,
  ModerationReport,
  UserProfile,
} from '../types/domain';

type AdminTab = 'analytics' | 'reports_items' | 'users' | 'moderation' | 'taxonomy' | 'announcements';

export function AdminPage() {
  const { user, isAdmin, refreshMeta } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [modReports, setModReports] = useState<ModerationReport[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  const [newCatName, setNewCatName] = useState('');
  const [newCatSensitive, setNewCatSensitive] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocCode, setNewLocCode] = useState('');
  const [newLocZone, setNewLocZone] = useState('Academic');

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'success'>('info');

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'found' | 'lost'; id: string; title: string } | null>(
    null
  );

  const loadAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [an, us, items, reps, cats, locs, anns] = await Promise.all([
        api.getAdminAnalytics(),
        api.getAdminUsers(),
        api.getAdminItems(),
        api.getAdminReports(),
        api.getAdminCategories(),
        api.getAdminLocations(),
        api.getAdminAnnouncements(),
      ]);
      setAnalytics(an);
      setUsersList(us);
      setFoundItems(items.found_items);
      setLostItems(items.lost_items);
      setModReports(reps);
      setCategories(cats);
      setLocations(locs);
      setAnnouncements(anns);
    } catch (err) {
      showToast({
        title: 'Admin load error',
        description: err instanceof Error ? err.message : 'Unable to fetch admin data.',
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="surface-card rounded-3xl p-8 text-center">
          <ShieldAlert className="mx-auto h-12 w-12 text-[var(--error-fg)]" aria-hidden="true" />
          <h1 className="type-title mt-4 text-[var(--text-primary)]">403 — Administrator Access Required</h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            This dashboard is restricted to verified college administrators and safety moderators.
          </p>
          <Link to="/" className="ui-btn ui-btn-navy mt-6">
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const handleToggleVerify = async (target: UserProfile) => {
    try {
      await api.updateAdminUser(target.id, { is_verified: !target.is_verified });
      showToast({ title: target.is_verified ? 'Verification removed' : 'User verified', tone: 'success' });
      await loadAll();
    } catch (err) {
      showToast({ title: 'Update failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleToggleSuspend = async (target: UserProfile) => {
    try {
      await api.updateAdminUser(target.id, {
        is_suspended: !target.is_suspended,
        suspension_reason: target.is_suspended ? null : 'Suspended by campus administrator',
      });
      showToast({ title: target.is_suspended ? 'User restored' : 'User suspended', tone: 'info' });
      await loadAll();
    } catch (err) {
      showToast({ title: 'Action failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleToggleModerator = async (target: UserProfile) => {
    try {
      const nextRole = target.admin_role === 'moderator' ? null : 'moderator';
      await api.updateAdminUser(target.id, { admin_role: nextRole });
      showToast({ title: nextRole ? 'Moderator access granted' : 'Moderator role removed', tone: 'success' });
      await loadAll();
    } catch (err) {
      showToast({ title: 'Action failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleModerateItem = async (
    itemType: 'found' | 'lost',
    id: string,
    action: 'clear_flag' | 'archive' | 'restore' | 'remove'
  ) => {
    try {
      await api.moderateItem(itemType, id, action);
      showToast({ title: 'Listing updated', tone: 'success' });
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      showToast({ title: 'Action failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.createCategory({ name: newCatName.trim(), icon: 'Package', is_sensitive: newCatSensitive, is_active: true });
      setNewCatName('');
      setNewCatSensitive(false);
      await Promise.all([loadAll(), refreshMeta()]);
      showToast({ title: 'Category created', tone: 'success' });
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleCreateLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim() || !newLocCode.trim()) return;
    try {
      await api.createLocation({
        name: newLocName.trim(),
        building_code: newLocCode.trim(),
        zone: newLocZone,
        is_active: true,
      });
      setNewLocName('');
      setNewLocCode('');
      await Promise.all([loadAll(), refreshMeta()]);
      showToast({ title: 'Campus location added', tone: 'success' });
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    try {
      await api.createAnnouncement({ title: annTitle.trim(), body: annBody.trim(), severity: annSeverity, is_active: true });
      setAnnTitle('');
      setAnnBody('');
      await Promise.all([loadAll(), refreshMeta()]);
      showToast({ title: 'Announcement published to campus', tone: 'success' });
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const openQueueCount = modReports.filter((r) => r.status === 'open').length;
  const maxCategoryTotal = analytics
    ? Math.max(1, ...analytics.by_category.map((r) => r.lost_count + r.found_count))
    : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="type-display text-[var(--text-primary)]">Campus Admin &amp; Safety Console</h1>
        <p className="mt-1 text-base text-[var(--text-secondary)]">
          Manage users, moderate flagged reports and chats, configure campus locations, and track return rates.
        </p>
      </div>

      {/* Segmented Console Tabs */}
      <SegmentedControl<AdminTab>
        roleMode="tablist"
        ariaLabel="Admin console sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'analytics', label: 'Overview', icon: <BarChart3 className="h-4 w-4" /> },
          {
            value: 'reports_items',
            label: 'All Reports',
            count: foundItems.length + lostItems.length,
            icon: <ShieldCheck className="h-4 w-4" />,
          },
          { value: 'users', label: 'Users', count: usersList.length, icon: <Users className="h-4 w-4" /> },
          {
            value: 'moderation',
            label: 'Moderation',
            count: openQueueCount,
            icon: <AlertTriangle className="h-4 w-4" />,
          },
          { value: 'taxonomy', label: 'Taxonomy', icon: <FolderCog className="h-4 w-4" /> },
          { value: 'announcements', label: 'Announcements', count: announcements.length, icon: <Megaphone className="h-4 w-4" /> },
        ]}
      />

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
          <div className="skeleton h-64 rounded-2xl" />
        </div>
      ) : (
        <>
          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="surface-card rounded-2xl p-5">
                  <p className="text-sm font-semibold text-[var(--text-muted)]">Return Success Rate</p>
                  <p className="type-title tabular-nums mt-2 text-[var(--status-returned-fg)]">
                    {analytics.return_rate_percent}%
                  </p>
                  <p className="tabular-nums mt-1 text-sm text-[var(--text-secondary)]">
                    {analytics.successfully_returned} of {analytics.total_reported} reports returned
                  </p>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <p className="text-sm font-semibold text-[var(--text-muted)]">Registered Campus Users</p>
                  <p className="type-title tabular-nums mt-2 text-[var(--text-primary)]">{analytics.total_users}</p>
                  <p className="tabular-nums mt-1 text-sm text-[var(--text-secondary)]">
                    {analytics.verified_users} verified • {analytics.suspended_users} suspended
                  </p>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <p className="text-sm font-semibold text-[var(--text-muted)]">Pending Ownership Claims</p>
                  <p className="type-title tabular-nums mt-2 text-[var(--status-pending-fg)]">
                    {analytics.pending_claims}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Awaiting finder verification</p>
                </div>
                <div className="surface-card rounded-2xl p-5">
                  <p className="text-sm font-semibold text-[var(--text-muted)]">Open Safety Reports</p>
                  <p className="type-title tabular-nums mt-2 text-[var(--error-fg)]">
                    {analytics.open_moderation_reports}
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">Flagged items or chats</p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="surface-card rounded-2xl p-6 space-y-4">
                  <h2 className="type-headline text-[var(--text-primary)]">Reports by Category</h2>
                  <div className="space-y-3">
                    {analytics.by_category.map((row) => {
                      const total = row.lost_count + row.found_count;
                      const widthPct = total === 0 ? 0 : Math.max(6, Math.round((total / maxCategoryTotal) * 100));
                      return (
                        <div key={row.category_name} className="space-y-1.5 text-sm">
                          <div className="flex flex-wrap justify-between gap-2 font-semibold">
                            <span className="text-[var(--text-primary)]">{row.category_name}</span>
                            <span className="tabular-nums text-[var(--text-muted)]">
                              {row.found_count} found / {row.lost_count} lost / {row.returned_count} returned
                            </span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                            <div
                              className="bar-striped h-full rounded-full bg-[var(--brand-teal)] transition-all"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="surface-card rounded-2xl p-6 space-y-4">
                  <h2 className="type-headline text-[var(--text-primary)]">Top Campus Locations</h2>
                  <div className="space-y-2">
                    {analytics.by_location.map((loc) => (
                      <div
                        key={loc.location_name}
                        className="surface-subtle flex items-center justify-between rounded-xl px-4 py-3 text-sm"
                      >
                        <span className="font-semibold text-[var(--text-primary)]">{loc.location_name}</span>
                        <span className="font-mono-code tabular-nums font-bold text-[var(--text-primary)]">
                          {loc.total_count} reports
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'reports_items' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h2 className="type-headline tabular-nums text-[var(--text-primary)]">
                  Found Item Reports ({foundItems.length})
                </h2>
                <div tabIndex={0} role="region" aria-label="Found reports table" className="table-wrapper">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Reporter</th>
                        <th>Status</th>
                        <th>Location</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {foundItems.map((fi) => (
                        <tr key={fi.id}>
                          <td data-label="Item">
                            <Link
                              to={`/found/${fi.id}`}
                              className="inline-flex min-h-[44px] items-center font-bold text-[var(--brand-teal)] hover:underline"
                            >
                              {fi.title}
                            </Link>
                            <div className="font-mono-code tabular-nums type-caption text-[var(--text-muted)]">
                              {fi.reference_code} {fi.is_flagged ? '• FLAGGED' : ''}
                            </div>
                          </td>
                          <td data-label="Reporter">{fi.reporter.full_name}</td>
                          <td data-label="Status">
                            <StatusBadge status={fi.status} mode="found" />
                          </td>
                          <td data-label="Location">{fi.found_location?.name}</td>
                          <td data-label="Actions">
                            <div className="flex flex-wrap gap-2">
                              {fi.is_flagged && (
                                <Button variant="secondary" onClick={() => void handleModerateItem('found', fi.id, 'clear_flag')}>
                                  Clear Flag
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  void handleModerateItem(
                                    'found',
                                    fi.id,
                                    fi.status === 'archived' ? 'restore' : 'archive'
                                  )
                                }
                              >
                                {fi.status === 'archived' ? 'Restore' : 'Archive'}
                              </Button>
                              <Button
                                variant="danger-outline"
                                onClick={() => setDeleteTarget({ type: 'found', id: fi.id, title: fi.title })}
                              >
                                Remove
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="type-headline tabular-nums text-[var(--text-primary)]">
                  Lost Item Reports ({lostItems.length})
                </h2>
                <div tabIndex={0} role="region" aria-label="Lost reports table" className="table-wrapper">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Reporter</th>
                        <th>Status</th>
                        <th>Location</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lostItems.map((li) => (
                        <tr key={li.id}>
                          <td data-label="Item">
                            <Link
                              to={`/lost/${li.id}`}
                              className="inline-flex min-h-[44px] items-center font-bold text-[var(--brand-navy)] hover:underline"
                            >
                              {li.title}
                            </Link>
                            <div className="font-mono-code tabular-nums type-caption text-[var(--text-muted)]">
                              {li.reference_code} {li.is_flagged ? '• FLAGGED' : ''}
                            </div>
                          </td>
                          <td data-label="Reporter">{li.reporter.full_name}</td>
                          <td data-label="Status">
                            <StatusBadge status={li.status} mode="lost" />
                          </td>
                          <td data-label="Location">{li.lost_location?.name}</td>
                          <td data-label="Actions">
                            <div className="flex flex-wrap gap-2">
                              {li.is_flagged && (
                                <Button variant="secondary" onClick={() => void handleModerateItem('lost', li.id, 'clear_flag')}>
                                  Clear Flag
                                </Button>
                              )}
                              <Button
                                variant="secondary"
                                onClick={() =>
                                  void handleModerateItem(
                                    'lost',
                                    li.id,
                                    li.status === 'archived' ? 'restore' : 'archive'
                                  )
                                }
                              >
                                {li.status === 'archived' ? 'Restore' : 'Archive'}
                              </Button>
                              <Button
                                variant="danger-outline"
                                onClick={() => setDeleteTarget({ type: 'lost', id: li.id, title: li.title })}
                              >
                                Remove
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div tabIndex={0} role="region" aria-label="Registered users table" className="table-wrapper">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td data-label="User">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[var(--text-primary)]">{u.full_name}</span>
                          <VerifiedBadge isVerified={u.is_verified} role={u.role} />
                        </div>
                        <div className="type-caption text-[var(--text-muted)]">
                          {u.email} • {u.admin_role || u.role}
                        </div>
                      </td>
                      <td data-label="Department">
                        {u.department}
                        <div className="type-caption text-[var(--text-muted)]">{u.year_or_role}</div>
                      </td>
                      <td data-label="Status">
                        {u.is_suspended ? (
                          <span className="type-caption rounded-full bg-[var(--status-lost-bg)] px-3 py-1 font-semibold text-[var(--status-lost-fg)]">
                            Suspended
                          </span>
                        ) : (
                          <span className="type-caption rounded-full bg-[var(--status-returned-bg)] px-3 py-1 font-semibold text-[var(--status-returned-fg)]">
                            Active
                          </span>
                        )}
                      </td>
                      <td data-label="Actions">
                        <div className="flex flex-wrap gap-2">
                          <Button variant="secondary" onClick={() => void handleToggleVerify(u)}>
                            {u.is_verified ? 'Unverify' : 'Verify'}
                          </Button>
                          {(user.admin_role === 'admin' || user.role === 'admin') && u.id !== user.id && (
                            <Button variant="secondary" onClick={() => void handleToggleModerator(u)}>
                              {u.admin_role === 'moderator' ? 'Remove Mod' : 'Make Mod'}
                            </Button>
                          )}
                          {u.id !== user.id && (
                            <Button
                              variant={u.is_suspended ? 'primary' : 'danger-outline'}
                              onClick={() => void handleToggleSuspend(u)}
                            >
                              {u.is_suspended ? 'Restore' : 'Suspend'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'moderation' && (
            <div className="space-y-4">
              {modReports.length === 0 ? (
                <div className="surface-card rounded-2xl p-10 text-center text-base text-[var(--text-muted)]">
                  No reported items, chats, or users in the moderation queue.
                </div>
              ) : (
                modReports.map((r) => (
                  <div key={r.id} className="surface-card rounded-2xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="type-caption rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 font-bold uppercase text-[var(--text-secondary)]">
                          {r.target_type.replace('_', ' ')}
                        </span>
                        <span className="text-base font-bold text-[var(--text-primary)]">{r.target_label}</span>
                      </div>
                      <span
                        className={`type-caption rounded-full px-3 py-1 font-semibold ${
                          r.status === 'resolved'
                            ? 'bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]'
                            : r.status === 'dismissed'
                              ? 'bg-[var(--status-archived-bg)] text-[var(--status-archived-fg)]'
                              : 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <p className="text-sm text-[var(--text-secondary)]">
                      <strong>Reason:</strong> {r.reason} — {r.details}
                    </p>
                    <p className="type-caption tabular-nums text-[var(--text-muted)]">
                      Reported by {r.reporter?.full_name} on {new Date(r.created_at).toLocaleString()}
                    </p>
                    {r.status !== 'resolved' && r.status !== 'dismissed' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          variant="primary"
                          onClick={() =>
                            void api
                              .updateAdminReport(r.id, { status: 'resolved', resolution_note: 'Reviewed by moderator' })
                              .then(loadAll)
                          }
                        >
                          Mark Resolved
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            void api
                              .updateAdminReport(r.id, { status: 'dismissed', resolution_note: 'No violation found' })
                              .then(loadAll)
                          }
                        >
                          Dismiss
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'taxonomy' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="surface-card rounded-2xl p-6 space-y-4">
                <h2 className="type-headline text-[var(--text-primary)]">Categories</h2>
                <form onSubmit={handleCreateCategory} className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    aria-label="New category name"
                    placeholder="New category name"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="field-control flex-1"
                  />
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] pl-3 pr-1">
                    <span id="cat-sensitive-lbl" className="text-sm font-medium text-[var(--text-primary)]">
                      Sensitive
                    </span>
                    <SwitchToggle
                      checked={newCatSensitive}
                      onChange={setNewCatSensitive}
                      ariaLabelledBy="cat-sensitive-lbl"
                    />
                  </div>
                  <Button type="submit" variant="primary">
                    Add
                  </Button>
                </form>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {categories.map((c) => {
                    const rowId = `cat-name-${c.id}`;
                    return (
                      <div key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <div className="min-w-0">
                          <span id={rowId} className="font-semibold text-[var(--text-primary)]">
                            {c.name}
                          </span>
                          {c.is_sensitive && (
                            <span className="type-caption ml-2 rounded-md bg-[var(--status-pending-bg)] px-2 py-0.5 font-semibold text-[var(--status-pending-fg)]">
                              Sensitive
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="type-caption font-medium text-[var(--text-muted)]">
                            {c.is_active ? 'Active' : 'Hidden'}
                          </span>
                          <SwitchToggle
                            checked={c.is_active}
                            ariaLabel={`Toggle ${c.name} active`}
                            onChange={(next) =>
                              void api
                                .updateCategory(c.id, { is_active: next })
                                .then(() => Promise.all([loadAll(), refreshMeta()]))
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="surface-card rounded-2xl p-6 space-y-4">
                <h2 className="type-headline text-[var(--text-primary)]">Campus Locations</h2>
                <form onSubmit={handleCreateLocation} className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    aria-label="Location name"
                    placeholder="Location name"
                    value={newLocName}
                    onChange={(e) => setNewLocName(e.target.value)}
                    className="field-control sm:col-span-2"
                  />
                  <input
                    type="text"
                    aria-label="Building code"
                    placeholder="Code (e.g. GYM)"
                    value={newLocCode}
                    onChange={(e) => setNewLocCode(e.target.value)}
                    className="field-control"
                  />
                  <select
                    aria-label="Location zone"
                    value={newLocZone}
                    onChange={(e) => setNewLocZone(e.target.value)}
                    className="field-control sm:col-span-2"
                  >
                    <option value="Academic">Academic</option>
                    <option value="Dining">Dining</option>
                    <option value="Recreation">Recreation</option>
                    <option value="Transit">Transit</option>
                    <option value="Residential">Residential</option>
                    <option value="Administration">Administration</option>
                  </select>
                  <Button type="submit" variant="navy">
                    Add Location
                  </Button>
                </form>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {locations.map((l) => (
                    <div key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <span className="font-semibold text-[var(--text-primary)]">{l.name}</span>
                        <span className="font-mono-code type-caption ml-2 text-[var(--text-muted)]">
                          {l.building_code} • {l.zone}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="type-caption font-medium text-[var(--text-muted)]">
                          {l.is_active ? 'Active' : 'Hidden'}
                        </span>
                        <SwitchToggle
                          checked={l.is_active}
                          ariaLabel={`Toggle ${l.name} active`}
                          onChange={(next) =>
                            void api
                              .updateLocation(l.id, { is_active: next })
                              .then(() => Promise.all([loadAll(), refreshMeta()]))
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'announcements' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form onSubmit={handleCreateAnnouncement} className="surface-card rounded-2xl p-6 space-y-4 lg:col-span-5">
                <h2 className="type-headline text-[var(--text-primary)]">Publish Campus Announcement</h2>
                <div>
                  <FieldLabel htmlFor="ann-title" required>
                    Title
                  </FieldLabel>
                  <input
                    id="ann-title"
                    type="text"
                    required
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    className="field-control"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ann-body" required>
                    Message
                  </FieldLabel>
                  <textarea
                    id="ann-body"
                    rows={3}
                    required
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    className="field-control min-h-[96px]"
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="ann-sev">Severity</FieldLabel>
                  <select
                    id="ann-sev"
                    value={annSeverity}
                    onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning' | 'success')}
                    className="field-control"
                  >
                    <option value="info">Info</option>
                    <option value="warning">Warning / Urgent Notice</option>
                    <option value="success">Positive Update</option>
                  </select>
                </div>
                <Button type="submit" variant="primary" size="lg" className="w-full">
                  Publish &amp; Notify Campus
                </Button>
              </form>

              <div className="space-y-4 lg:col-span-7">
                {announcements.map((a) => (
                  <div key={a.id} className="surface-card flex flex-wrap items-start justify-between gap-4 rounded-2xl p-5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-[var(--text-primary)]">{a.title}</span>
                        <span
                          className={`type-caption rounded-full px-2.5 py-0.5 font-semibold uppercase ${
                            a.severity === 'warning'
                              ? 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                              : a.severity === 'success'
                                ? 'bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]'
                                : 'bg-[var(--status-info-bg)] text-[var(--status-info-fg)]'
                          }`}
                        >
                          {a.severity}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">{a.body}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="type-caption font-medium text-[var(--text-muted)]">
                        {a.is_active ? 'Active' : 'Paused'}
                      </span>
                      <SwitchToggle
                        checked={a.is_active}
                        ariaLabel={`Toggle announcement ${a.title}`}
                        onChange={(next) =>
                          void api
                            .updateAnnouncement(a.id, { is_active: next })
                            .then(() => Promise.all([loadAll(), refreshMeta()]))
                        }
                      />
                      <Button
                        variant="danger-outline"
                        onClick={() =>
                          void api.deleteAnnouncement(a.id).then(() => Promise.all([loadAll(), refreshMeta()]))
                        }
                        aria-label={`Delete announcement ${a.title}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Listing Permanently?"
        description={`Are you sure you want to remove "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Remove Listing"
        destructive
        onConfirm={() => {
          if (deleteTarget) void handleModerateItem(deleteTarget.type, deleteTarget.id, 'remove');
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
