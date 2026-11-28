import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Filter, PlusCircle, RotateCcw, Search } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ItemCard } from '../components/ItemCard';
import { Button } from '../components/ui/Primitives';
import type { FoundItem, ItemFilters, LostItem } from '../types/domain';

export function ItemsFeedPage({ mode }: { mode: 'found' | 'lost' }) {
  const { categories, locations } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [categoryId, setCategoryId] = useState(searchParams.get('cat') || '');
  const [locationId, setLocationId] = useState(searchParams.get('loc') || '');
  const [status, setStatus] = useState<ItemFilters['status']>(
    (searchParams.get('status') as ItemFilters['status']) || 'active'
  );
  const [dateRange, setDateRange] = useState<ItemFilters['dateRange']>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');

  const [foundItems, setFoundItems] = useState<FoundItem[]>([]);
  const [lostItems, setLostItems] = useState<LostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isFound = mode === 'found';

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
    setCategoryId(searchParams.get('cat') || '');
    setLocationId(searchParams.get('loc') || '');
  }, [mode, searchParams]);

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
    setSearchParams({});
  };

  const itemsCount = isFound ? foundItems.length : lostItems.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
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

      {/* Status Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
          {[
            { id: 'active', label: isFound ? 'Active / Available' : 'Still Missing' },
            { id: 'returned', label: isFound ? 'Returned' : 'Recovered' },
            { id: 'archived', label: 'Archived' },
            { id: 'all', label: 'All History' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatus(tab.id as ItemFilters['status'])}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold transition ${
                status === tab.id
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-sm font-semibold text-[var(--text-muted)]">
          Showing {itemsCount} {itemsCount === 1 ? 'report' : 'reports'}
        </span>
      </div>

      {/* Search & Multi-Facet Filter Bar */}
      <search className="surface-card rounded-2xl p-4 sm:p-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <label htmlFor="feed-search" className="mb-1.5 block text-sm font-semibold text-[var(--text-secondary)]">
              Search keyword or reference code
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                id="feed-search"
                type="search"
                placeholder={isFound ? 'Search title, description, FND-1041...' : 'Search title, description, LST-2011...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="field-control pl-10"
              />
            </div>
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
                onChange={(e) => setDateRange(e.target.value as ItemFilters['dateRange'])}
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
      </search>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-[var(--status-lost-bg)] p-5 text-sm font-medium text-[var(--status-lost-fg)]"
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
          <h2 className="mt-4 text-xl font-bold">No matching items found</h2>
          <p className="mt-1.5 text-base text-[var(--text-secondary)]">
            Try clearing one of your filters or switching the status tab to All History.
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
