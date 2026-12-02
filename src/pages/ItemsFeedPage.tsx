import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, Filter, PlusCircle, RotateCcw } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ItemCard } from '../components/ItemCard';
import { Button, SearchField, SegmentedControl } from '../components/ui/Primitives';
import type { FoundItem, ItemFilters, LostItem } from '../types/domain';

type FeedStatus = 'active' | 'claim_pending' | 'returned' | 'archived' | 'all';

const VALID_STATUSES = new Set<FeedStatus>(['active', 'claim_pending', 'returned', 'archived', 'all']);
const VALID_RANGES = new Set<NonNullable<ItemFilters['dateRange']>>(['all', 'today', '7d', '30d', 'custom']);

function parseStatusParam(raw: string | null): FeedStatus {
  if (raw && VALID_STATUSES.has(raw as FeedStatus)) return raw as FeedStatus;
  return 'active';
}

function parseRangeParam(raw: string | null): NonNullable<ItemFilters['dateRange']> {
  if (raw && VALID_RANGES.has(raw as NonNullable<ItemFilters['dateRange']>)) {
    return raw as NonNullable<ItemFilters['dateRange']>;
  }
  return 'all';
}

export function ItemsFeedPage({ mode }: { mode: 'found' | 'lost' }) {
  const { categories, locations } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [categoryId, setCategoryId] = useState(searchParams.get('cat') || '');
  const [locationId, setLocationId] = useState(searchParams.get('loc') || '');
  const [status, setStatus] = useState<FeedStatus>(() => parseStatusParam(searchParams.get('status')));
  const [dateRange, setDateRange] = useState<NonNullable<ItemFilters['dateRange']>>(() =>
    parseRangeParam(searchParams.get('range'))
  );
  const [dateFrom, setDateFrom] = useState(searchParams.get('from') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('to') || '');
  const [sort, setSort] = useState<'newest' | 'oldest'>(
    searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest'
  );
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isFound = mode === 'found';

  // Sync external URL navigation (e.g., searching from HomePage or switching Found <-> Lost routes)
  const spKey = searchParams.toString();
  useEffect(() => {
    const nextSearch = searchParams.get('q') || '';
    const nextCat = searchParams.get('cat') || '';
    const nextLoc = searchParams.get('loc') || '';
    const nextStatus = parseStatusParam(searchParams.get('status'));
    const nextRange = parseRangeParam(searchParams.get('range'));
    const nextFrom = searchParams.get('from') || '';
    const nextTo = searchParams.get('to') || '';
    const nextSort = searchParams.get('sort') === 'oldest' ? 'oldest' : 'newest';

    setSearch(nextSearch);
    setCategoryId(nextCat);
    setLocationId(nextLoc);
    setStatus(nextStatus);
    setDateRange(nextRange);
    setDateFrom(nextFrom);
    setDateTo(nextTo);
    setSort(nextSort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, spKey]);

  // Write local filter changes back to URL query string for reload round-trips
  useEffect(() => {
    const next = new URLSearchParams();
    if (search.trim()) next.set('q', search.trim());
    if (categoryId) next.set('cat', categoryId);
    if (locationId) next.set('loc', locationId);
    if (status !== 'active') next.set('status', status);
    if (dateRange !== 'all') next.set('range', dateRange);
    if (dateRange === 'custom' && dateFrom) next.set('from', dateFrom);
    if (dateRange === 'custom' && dateTo) next.set('to', dateTo);
    if (sort !== 'newest') next.set('sort', sort);

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [search, categoryId, locationId, status, dateRange, dateFrom, dateTo, sort, searchParams, setSearchParams]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const filters: ItemFilters = {
          search: search.trim() || undefined,
          categoryId: categoryId || undefined,
          locationId: locationId || undefined,
          status,
          dateRange,
          dateFrom: dateRange === 'custom' ? dateFrom : undefined,
          dateTo: dateRange === 'custom' ? dateTo : undefined,
          sort,
        };
        if (isFound) {
          const items = await api.listFoundItems(filters);
          if (active) setFoundItems(items);
        } else {
          const items = await api.listLostItems(filters);
          if (active) setLostItems(items);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load items.');
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isFound, search, categoryId, locationId, status, dateRange, dateFrom, dateTo, sort]);

  const resetFilters = () => {
    setSearch('');
    setCategoryId('');
    setLocationId('');
    setStatus('active');
    setDateRange('all');
    setDateFrom('');
    setDateTo('');
    setSort('newest');
    setSearchParams({}, { replace: true });
  };

  const activeFacetCount =
    (categoryId ? 1 : 0) +
    (locationId ? 1 : 0) +
    (dateRange !== 'all' ? 1 : 0) +
    (sort !== 'newest' ? 1 : 0);

  const itemsCount = isFound ? foundItems.length : lostItems.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="type-display text-[var(--text-primary)]">
            {isFound ? 'Found Items Feed' : 'Lost Items Feed'}
          </h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            {isFound
              ? 'Browse belongings turned in across campus. Submit a private claim or message the finder.'
              : 'Help reunite fellow students and staff with missing items reported around campus.'}
          </p>
        </div>

        <Link
          to={isFound ? '/report-found' : '/report-lost'}
          className={`ui-btn ui-btn-lg ${isFound ? 'ui-btn-primary' : 'ui-btn-navy'}`}
        >
          <PlusCircle className="h-5 w-5" aria-hidden="true" />
          {isFound ? 'Report Found Item' : 'Report Lost Item'}
        </Link>
      </div>

      {/* Status Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          roleMode="tablist"
          ariaLabel="Filter items by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'active', label: isFound ? 'Active' : 'Still Missing' },
            { value: 'claim_pending', label: isFound ? 'Claim Pending' : 'Match Pending' },
            { value: 'returned', label: isFound ? 'Returned' : 'Recovered' },
            { value: 'archived', label: 'Archived' },
            { value: 'all', label: 'All' },
          ]}
        />

        <span className="tabular-nums text-sm font-semibold text-[var(--text-muted)]">
          Showing {itemsCount} {itemsCount === 1 ? 'report' : 'reports'}
        </span>
      </div>

      {/* Search & Multi-Facet Filter Bar */}
      <search className="surface-card rounded-2xl p-4 sm:p-6">
        <div className="flex items-end gap-3 md:hidden">
          <div className="min-w-0 flex-1">
            <label htmlFor="feed-search-mobile" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
              Search keyword or code
            </label>
            <SearchField
              id="feed-search-mobile"
              value={search}
              onChange={setSearch}
              placeholder={isFound ? 'Search title, FND-1041...' : 'Search title, LST-2011...'}
            />
          </div>
          <Button
            variant="secondary"
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="shrink-0"
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            <span>Filters{activeFacetCount > 0 ? ` (${activeFacetCount})` : ''}</span>
            {mobileFiltersOpen ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>

        <div className={`${mobileFiltersOpen ? 'mt-4 block' : 'hidden'} md:mt-0 md:block`}>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <div className="hidden md:block lg:col-span-2">
              <label htmlFor="feed-search" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                Search keyword or reference code
              </label>
              <SearchField
                id="feed-search"
                value={search}
                onChange={setSearch}
                placeholder={isFound ? 'Search title, description, FND-1041...' : 'Search title, description, LST-2011...'}
              />
            </div>

            <div>
              <label htmlFor="feed-category" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                Category
              </label>
              <select
                id="feed-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="field-control"
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="feed-location" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                Campus Location
              </label>
              <select
                id="feed-location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="field-control"
              >
                <option value="">All locations</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="feed-sort" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                Sort Order
              </label>
              <select
                id="feed-sort"
                value={sort}
                onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
                className="field-control"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label htmlFor="feed-date" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                  Date filter
                </label>
                <select
                  id="feed-date"
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as NonNullable<ItemFilters['dateRange']>)}
                  className="field-control min-w-[180px]"
                >
                  <option value="all">Any date</option>
                  <option value="today">Today</option>
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="custom">Custom date range</option>
                </select>
              </div>

              {dateRange === 'custom' && (
                <>
                  <div>
                    <label htmlFor="feed-from" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                      From
                    </label>
                    <input
                      id="feed-from"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="field-control"
                    />
                  </div>
                  <div>
                    <label htmlFor="feed-to" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
                      To
                    </label>
                    <input
                      id="feed-to"
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="field-control"
                    />
                  </div>
                </>
              )}
            </div>

            <Button variant="secondary" onClick={resetFilters}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset Filters
            </Button>
          </div>
        </div>
      </search>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-5 text-sm font-medium text-[var(--status-lost-fg)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="surface-card rounded-2xl p-4 space-y-3">
              <div className="skeleton aspect-[4/3] w-full" />
              <div className="skeleton h-6 w-3/4" />
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-11 w-full" />
            </div>
          ))}
        </div>
      ) : itemsCount === 0 ? (
        <div className="surface-card rounded-2xl p-12 text-center">
          <Filter className="mx-auto h-10 w-10 text-[var(--text-muted)]" aria-hidden="true" />
          <h2 className="type-headline mt-4 text-[var(--text-primary)]">No matching items found</h2>
          <p className="mt-1.5 text-base text-[var(--text-secondary)]">
            Try clearing one of your filters or switching the status tab to All.
          </p>
          <Button variant="primary" onClick={resetFilters} className="mt-5">
            Clear Filters
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {isFound
            ? foundItems.map((item) => <ItemCard key={item.id} type="found" item={item} />)
            : lostItems.map((item) => <ItemCard key={item.id} type="lost" item={item} />)}
        </div>
      )}
    </div>
  );
}
