import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Info,
  PackageCheck,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { CategoryIcon } from '../components/Badges';
import { ItemCard } from '../components/ItemCard';
import { Button, SearchField, SegmentedControl } from '../components/ui/Primitives';
import type { DashboardSummary, FoundItem, LostItem } from '../types/domain';

export function HomePage() {
  const { user, categories, announcements } = useAuth();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentFound, setRecentFound] = useState<FoundItem[]>([]);
  const [recentLost, setRecentLost] = useState<LostItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [searchScope, setSearchScope] = useState<'found' | 'lost'>('found');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [sum, found, lost] = await Promise.all([
          api.getDashboardSummary(),
          api.listFoundItems({ status: 'active', categoryId: selectedCategory || undefined, sort: 'newest' }),
          api.listLostItems({ status: 'active', categoryId: selectedCategory || undefined, sort: 'newest' }),
        ]);
        if (!active) return;
        setSummary(sum);
        setRecentFound(found.slice(0, 4));
        setRecentLost(lost.slice(0, 4));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [selectedCategory]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (selectedCategory) params.set('cat', selectedCategory);
    const qs = params.toString();
    navigate(`/${searchScope}${qs ? `?${qs}` : ''}`);
  };

  return (
    <div className="space-y-8">
      {/* Campus Announcements */}
      {announcements.length > 0 && (
        <div className="space-y-3" aria-label="Campus announcements">
          {announcements.slice(0, 2).map((ann) => (
            <div
              key={ann.id}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
                ann.severity === 'warning'
                  ? 'border-[var(--status-pending-fg)]/30 bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                  : ann.severity === 'success'
                    ? 'border-[var(--status-returned-fg)]/30 bg-[var(--status-returned-bg)] text-[var(--status-returned-fg)]'
                    : 'border-[var(--status-info-fg)]/25 bg-[var(--status-info-bg)] text-[var(--status-info-fg)]'
              }`}
            >
              {ann.severity === 'warning' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : ann.severity === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              )}
              <div className="leading-relaxed">
                <span className="font-bold">{ann.title}: </span>
                <span>{ann.body}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Front Desk Hero, Scoped Search Console & Campus Custody Ledger */}
      <section className="surface-card overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <h1 className="type-display text-[var(--text-primary)]">
              {user ? `Welcome back, ${user.full_name}` : 'Campus Lost & Found'}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[var(--text-secondary)]">
              Report missing belongings, register items you are keeping safe, verify ownership privately, and coordinate
              secure campus pickup across Crestview University.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/report-lost" className="ui-btn ui-btn-navy ui-btn-lg">
                <PlusCircle className="h-5 w-5" aria-hidden="true" />
                Report Lost Item
              </Link>
              <Link to="/report-found" className="ui-btn ui-btn-primary ui-btn-lg">
                <PackageCheck className="h-5 w-5" aria-hidden="true" />
                Report Found Item
              </Link>
            </div>
          </div>

          {/* Scoped Search Console */}
          <div className="surface-subtle rounded-2xl p-5 sm:p-6 lg:col-span-5">
            <search>
              <form onSubmit={handleSearchSubmit} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="home-search" className="text-sm font-bold text-[var(--text-primary)]">
                    Search Campus Registry
                  </label>
                  <SegmentedControl
                    ariaLabel="Search feed scope"
                    value={searchScope}
                    onChange={setSearchScope}
                    options={[
                      { value: 'found', label: 'Found' },
                      { value: 'lost', label: 'Lost' },
                    ]}
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <SearchField
                    id="home-search"
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder={
                      searchScope === 'found'
                        ? 'Headphones, wallet, FND-1041...'
                        : 'Backpack, keys, LST-2011...'
                    }
                    className="flex-1"
                  />
                  <Button type="submit" variant="primary" size="lg">
                    Search
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-[var(--text-secondary)]">
                  <span>Browse feeds:</span>
                  <Link to="/found" className="ui-btn ui-btn-tinted px-3 text-xs">
                    Found Items
                  </Link>
                  <Link to="/lost" className="ui-btn ui-btn-secondary px-3 text-xs">
                    Lost Items
                  </Link>
                </div>
              </form>
            </search>
          </div>
        </div>

        {/* Campus Custody Ledger (tabular-nums) */}
        <div
          aria-label="Campus custody ledger"
          className="mt-8 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-6 lg:grid-cols-4"
        >
          <div className="surface-subtle rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Total Reported</span>
              <ClipboardList className="h-4 w-4 shrink-0 text-[var(--brand-navy)]" aria-hidden="true" />
            </div>
            <p className="type-title tabular-nums mt-2 text-[var(--text-primary)]">
              {summary ? summary.total_reported : '—'}
            </p>
          </div>

          <div className="surface-subtle rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Available to Collect</span>
              <PackageCheck className="h-4 w-4 shrink-0 text-[var(--brand-teal)]" aria-hidden="true" />
            </div>
            <p className="type-title tabular-nums mt-2 text-[var(--brand-teal)]">
              {summary ? summary.available_for_collection : '—'}
            </p>
          </div>

          <div className="surface-subtle rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Successfully Returned</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-returned-fg)]" aria-hidden="true" />
            </div>
            <p className="type-title tabular-nums mt-2 text-[var(--status-returned-fg)]">
              {summary ? summary.successfully_returned : '—'}
            </p>
            {summary && (
              <p className="type-caption tabular-nums mt-1 font-medium text-[var(--text-muted)]">
                {summary.return_rate_percent}% campus return rate
              </p>
            )}
          </div>

          <div className="surface-subtle rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Recent Reports (7d)</span>
              <Sparkles className="h-4 w-4 shrink-0 text-[var(--status-pending-fg)]" aria-hidden="true" />
            </div>
            <p className="type-title tabular-nums mt-2 text-[var(--text-primary)]">
              {summary ? summary.recent_reports_7d : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Category Quick Filters */}
      <section aria-label="Filter by category" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="type-headline text-[var(--text-primary)]">Browse by Category</h2>
          {selectedCategory && (
            <Button variant="ghost" onClick={() => setSelectedCategory('')}>
              Clear filter
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={selectedCategory === ''}
            onClick={() => setSelectedCategory('')}
            className={`ui-btn ${selectedCategory === '' ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
          >
            All Categories
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory((prev) => (prev === cat.id ? '' : cat.id))}
                className={`ui-btn ${active ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
              >
                <CategoryIcon icon={cat.icon} className="h-4 w-4" />
                {cat.name}
              </button>
            );
          })}
        </div>
      </section>

      {/* Recently Reported Found Items */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="type-title text-[var(--text-primary)]">
              Recently Reported Found Items
            </h2>
            <p className="mt-1 text-base text-[var(--text-secondary)]">
              Belongings currently held safely on campus waiting to be claimed.
            </p>
          </div>
          <Link to="/found" className="ui-btn ui-btn-secondary">
            View all found items
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="surface-card overflow-hidden rounded-2xl p-4 space-y-3">
                <div className="skeleton aspect-[4/3] w-full" />
                <div className="skeleton h-6 w-3/4" />
                <div className="skeleton h-4 w-full" />
              </div>
            ))}
          </div>
        ) : recentFound.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center">
            <p className="text-base font-bold text-[var(--text-primary)]">
              No active found items match this category.
            </p>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Try another category or check the Found Items feed including returned records.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recentFound.map((item) => (
              <ItemCard key={item.id} type="found" item={item} />
            ))}
          </div>
        )}
      </section>

      {/* Recently Reported Lost Items */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="type-title text-[var(--text-primary)]">
              Recently Reported Lost Items
            </h2>
            <p className="mt-1 text-base text-[var(--text-secondary)]">
              Students and staff searching for belongings misplaced across campus.
            </p>
          </div>
          <Link to="/lost" className="ui-btn ui-btn-secondary">
            View all lost items
          </Link>
        </div>

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="surface-card overflow-hidden rounded-2xl p-4 space-y-3">
                <div className="skeleton aspect-[4/3] w-full" />
                <div className="skeleton h-6 w-3/4" />
                <div className="skeleton h-4 w-full" />
              </div>
            ))}
          </div>
        ) : recentLost.length === 0 ? (
          <div className="surface-card rounded-2xl p-8 text-center">
            <p className="text-base font-bold text-[var(--text-primary)]">
              No active lost reports in this category.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recentLost.map((item) => (
              <ItemCard key={item.id} type="lost" item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
