import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Info,
  PackageCheck,
  PlusCircle,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { CategoryIcon } from '../components/Badges';
import { ItemCard } from '../components/ItemCard';
import { Button } from '../components/ui/Primitives';
import type { DashboardSummary, FoundItem, LostItem } from '../types/domain';

export function HomePage() {
  const { user, categories, announcements } = useAuth();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recentFound, setRecentFound] = useState<FoundItem[]>([]);
  const [recentLost, setRecentLost] = useState<LostItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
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
    navigate(`/found?${params.toString()}`);
  };

  return (
    <div className="space-y-8">
      {/* Campus Announcements */}
      {announcements.length > 0 && (
        <div className="space-y-3">
          {announcements.slice(0, 2).map((ann) => (
            <div
              key={ann.id}
              className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
                ann.severity === 'warning'
                  ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100'
                  : ann.severity === 'success'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100'
                    : 'border-sky-300 bg-sky-50 text-slate-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100'
              }`}
            >
              {ann.severity === 'warning' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#163366] dark:text-sky-300" aria-hidden="true" />
              )}
              <div className="leading-relaxed">
                <span className="font-bold">{ann.title}: </span>
                <span>{ann.body}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Hero Welcome & Primary Actions */}
      <section className="surface-card overflow-hidden rounded-3xl p-6 sm:p-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl">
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

          {/* Search Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-6 lg:col-span-5">
            <search>
              <form onSubmit={handleSearchSubmit} className="space-y-3">
                <label htmlFor="home-search" className="block text-sm font-bold text-[var(--text-primary)]">
                  Search Lost or Found Items
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="home-search"
                      type="search"
                      placeholder="Headphones, wallet, ID card, Lab 3..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="field-control pl-10"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="lg">
                    Search
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-[var(--text-secondary)]">
                  <span>Browse feeds:</span>
                  <Link
                    to="/found"
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-teal-soft)] px-3 font-semibold text-[var(--brand-teal)] hover:underline"
                  >
                    Found Items
                  </Link>
                  <Link
                    to="/lost"
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand-navy-soft)] px-3 font-semibold text-[var(--brand-navy)] hover:underline"
                  >
                    Lost Items
                  </Link>
                </div>
              </form>
            </search>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-6 lg:grid-cols-4">
          <div className="rounded-2xl bg-[var(--bg-subtle)]/70 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Total Items Reported</span>
              <ClipboardList className="h-4 w-4 shrink-0 text-[var(--brand-navy)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {summary ? summary.total_reported : '—'}
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--bg-subtle)]/70 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Available for Collection</span>
              <PackageCheck className="h-4 w-4 shrink-0 text-[var(--brand-teal)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--brand-teal)]">
              {summary ? summary.available_for_collection : '—'}
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--bg-subtle)]/70 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Successfully Returned</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-400">
              {summary ? summary.successfully_returned : '—'}
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--bg-subtle)]/70 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-sm font-medium text-[var(--text-secondary)]">
              <span>Recent Reports (7d)</span>
              <Sparkles className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {summary ? summary.recent_reports_7d : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Category Quick Filters */}
      <section aria-label="Filter by category" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">Browse by Category</h2>
          {selectedCategory && (
            <Button variant="ghost" onClick={() => setSelectedCategory('')}>
              Clear filter
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`ui-btn ${selectedCategory === '' ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory((prev) => (prev === cat.id ? '' : cat.id))}
              className={`ui-btn ${selectedCategory === cat.id ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
            >
              <CategoryIcon icon={cat.icon} className="h-4 w-4" />
              {cat.name}
            </button>
          ))}
        </div>
      </section>

      {/* Recently Reported Found Items */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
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
            <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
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
