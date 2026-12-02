import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Edit3, Eye, PlusCircle, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon, ClaimStatusBadge, StatusBadge } from '../components/Badges';
import { Button, SegmentedControl } from '../components/ui/Primitives';
import type { FoundItem, ItemClaim, LostItem } from '../types/domain';

type MyReportsTab = 'found' | 'lost' | 'claims_incoming' | 'claims_submitted';

export function MyReportsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<MyReportsTab>('found');
  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [incomingClaims, setIncomingClaims] = useState<ItemClaim[]>([]);
  const [submittedClaims, setSubmittedClaims] = useState<ItemClaim[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [found, lost, claims] = await Promise.all([
        api.listFoundItems({ reporterId: user.id, status: 'all' }),
        api.listLostItems({ reporterId: user.id, status: 'all' }),
        api.getMyClaims(),
      ]);
      setFoundItems(found);
      setLostItems(lost);
      setIncomingClaims(claims.incoming);
      setSubmittedClaims(claims.submitted);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const markFoundReturned = async (id: string) => {
    try {
      await api.updateFoundItem(id, { status: 'returned', returned_note: 'Marked returned from My Reports.' });
      showToast({ title: 'Marked as Returned', tone: 'success' });
      await loadAll();
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const markLostRecovered = async (id: string) => {
    try {
      await api.updateLostItem(id, { status: 'returned' });
      showToast({ title: 'Marked as Recovered', tone: 'success' });
      await loadAll();
    } catch (err) {
      showToast({ title: 'Error', description: err instanceof Error ? err.message : '', tone: 'error' });
    }
  };

  const pendingIncomingCount = incomingClaims.filter((c) => c.status === 'pending' || c.status === 'needs_info').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-display text-[var(--text-primary)]">My Reports &amp; Claims</h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            Manage items you reported, review incoming ownership claims, and track your claim requests.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link to="/report-found" className="ui-btn ui-btn-primary">
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report Found
          </Link>
          <Link to="/report-lost" className="ui-btn ui-btn-navy">
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Report Lost
          </Link>
        </div>
      </div>

      {/* Segmented Tabs */}
      <SegmentedControl<MyReportsTab>
        roleMode="tablist"
        ariaLabel="My reports and claims sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'found', label: 'My Found Items', count: foundItems.length },
          { value: 'lost', label: 'My Lost Items', count: lostItems.length },
          { value: 'claims_incoming', label: 'Claims to Review', count: pendingIncomingCount },
          { value: 'claims_submitted', label: 'My Submitted Claims', count: submittedClaims.length },
        ]}
      />

      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {tab === 'found' && (
            <div className="space-y-4">
              {foundItems.length === 0 ? (
                <div className="surface-card rounded-2xl p-10 text-center">
                  <p className="text-base font-bold text-[var(--text-primary)]">
                    You have not reported any found items yet.
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Found something on campus? Log it here to alert registered students and staff.
                  </p>
                  <Link to="/report-found" className="ui-btn ui-btn-primary mt-4">
                    Report a Found Item
                  </Link>
                </div>
              ) : (
                foundItems.map((item) => (
                  <div
                    key={item.id}
                    className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      {item.photo_urls[0] ? (
                        <img
                          src={item.photo_urls[0]}
                          alt={item.title}
                          className="h-16 w-20 shrink-0 rounded-xl object-cover bg-[var(--bg-subtle)]"
                        />
                      ) : (
                        <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                          <CategoryIcon icon={item.category?.icon} className="h-6 w-6 opacity-70" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} mode="found" />
                          <span className="font-mono-code tabular-nums type-caption text-[var(--text-muted)]">
                            {item.reference_code}
                          </span>
                          {Boolean(item.active_claims_count) && (
                            <span className="tabular-nums type-caption rounded-full bg-[var(--status-pending-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-pending-fg)]">
                              {item.active_claims_count} active claim(s)
                            </span>
                          )}
                        </div>
                        <h2 className="type-headline mt-1 truncate text-[var(--text-primary)]">{item.title}</h2>
                        <p className="tabular-nums text-sm text-[var(--text-secondary)]">
                          Found {item.found_date} • {item.current_keeping_location}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Link to={`/found/${item.id}`} className="ui-btn ui-btn-secondary">
                        <Eye className="h-4 w-4" aria-hidden="true" /> View
                      </Link>
                      <Link to={`/found/${item.id}/edit`} className="ui-btn ui-btn-secondary">
                        <Edit3 className="h-4 w-4" aria-hidden="true" /> Edit
                      </Link>
                      {item.status !== 'returned' && (
                        <Button variant="primary" onClick={() => void markFoundReturned(item.id)}>
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark Returned
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'lost' && (
            <div className="space-y-4">
              {lostItems.length === 0 ? (
                <div className="surface-card rounded-2xl p-10 text-center">
                  <p className="text-base font-bold text-[var(--text-primary)]">
                    You have not reported any lost items.
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Misplaced something on campus? File a lost report so finders can contact you directly.
                  </p>
                  <Link to="/report-lost" className="ui-btn ui-btn-navy mt-4">
                    Report a Lost Item
                  </Link>
                </div>
              ) : (
                lostItems.map((item) => (
                  <div
                    key={item.id}
                    className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      {item.photo_urls[0] ? (
                        <img
                          src={item.photo_urls[0]}
                          alt={item.title}
                          className="h-16 w-20 shrink-0 rounded-xl object-cover bg-[var(--bg-subtle)]"
                        />
                      ) : (
                        <div className="flex h-16 w-20 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                          <CategoryIcon icon={item.category?.icon} className="h-6 w-6 opacity-70" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={item.status} mode="lost" />
                          <span className="font-mono-code tabular-nums type-caption text-[var(--text-muted)]">
                            {item.reference_code}
                          </span>
                        </div>
                        <h2 className="type-headline mt-1 truncate text-[var(--text-primary)]">{item.title}</h2>
                        <p className="tabular-nums text-sm text-[var(--text-secondary)]">
                          Lost {item.lost_date} • {item.lost_location?.name}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link to={`/lost/${item.id}`} className="ui-btn ui-btn-secondary">
                        <Eye className="h-4 w-4" aria-hidden="true" /> View
                      </Link>
                      <Link to={`/lost/${item.id}/edit`} className="ui-btn ui-btn-secondary">
                        <Edit3 className="h-4 w-4" aria-hidden="true" /> Edit
                      </Link>
                      {item.status !== 'returned' && (
                        <Button variant="primary" onClick={() => void markLostRecovered(item.id)}>
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Mark Recovered
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'claims_incoming' && (
            <div className="space-y-4">
              {incomingClaims.length === 0 ? (
                <div className="surface-card rounded-2xl p-10 text-center">
                  <p className="text-base font-bold text-[var(--text-primary)]">
                    No incoming ownership claims yet.
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Claims submitted by campus owners on items you found will appear here for private verification.
                  </p>
                </div>
              ) : (
                incomingClaims.map((c) => (
                  <div key={c.id} className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ClaimStatusBadge status={c.status} />
                        <span className="type-headline text-[var(--text-primary)]">{c.found_item_title}</span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        Claimant: <strong>{c.claimant.full_name}</strong> ({c.claimant.department})
                      </p>
                      <p className="text-sm text-[var(--text-muted)]">Proof: {c.proof_details}</p>
                    </div>
                    <Link to={`/found/${c.found_item_id}`} className="ui-btn ui-btn-primary">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Review Claim
                    </Link>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'claims_submitted' && (
            <div className="space-y-4">
              {submittedClaims.length === 0 ? (
                <div className="surface-card rounded-2xl p-10 text-center">
                  <p className="text-base font-bold text-[var(--text-primary)]">
                    You have not submitted any ownership claims yet.
                  </p>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Spot your item in the Found feed? Submit a private claim to verify ownership.
                  </p>
                  <Link to="/found" className="ui-btn ui-btn-secondary mt-4">
                    Browse Found Items
                  </Link>
                </div>
              ) : (
                submittedClaims.map((c) => (
                  <div key={c.id} className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ClaimStatusBadge status={c.status} />
                        <span className="type-headline text-[var(--text-primary)]">{c.found_item_title}</span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">Your details: {c.proof_details}</p>
                      {c.verification_question && (
                        <p className="text-sm font-semibold text-[var(--status-info-fg)]">
                          Question from finder: {c.verification_question}
                        </p>
                      )}
                    </div>
                    <Link to={`/found/${c.found_item_id}`} className="ui-btn ui-btn-secondary">
                      Open Item
                    </Link>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
