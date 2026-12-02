import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, CheckCircle2, FileSearch, MapPin, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon, StatusBadge } from '../components/Badges';
import { PhotoUploader } from '../components/PhotoUploader';
import { Button, FieldLabel, SectionHeader } from '../components/ui/Primitives';

export function ReportLostPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const { categories, locations } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const today = new Date().toISOString().slice(0, 10);
  const [loading, setLoading] = useState(isEditing);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    category_id: '',
    description: '',
    distinguishing_features: '',
    lost_date: today,
    lost_location_id: '',
    lost_location_detail: '',
    reward_info: '',
    photo_urls: [] as string[],
  });

  useEffect(() => {
    if (!isEditing || !id) return;
    let active = true;
    api
      .getLostItem(id)
      .then((item) => {
        if (!active) return;
        setForm({
          title: item.title,
          category_id: item.category_id,
          description: item.description,
          distinguishing_features: item.distinguishing_features,
          lost_date: item.lost_date,
          lost_location_id: item.lost_location_id,
          lost_location_detail: item.lost_location_detail,
          reward_info: item.reward_info || '',
          photo_urls: item.photo_urls,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load lost item.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isEditing]);

  useEffect(() => {
    if (!isEditing && !form.category_id && categories.length > 0) {
      setForm((p) => ({ ...p, category_id: categories[0].id }));
    }
    if (!isEditing && !form.lost_location_id && locations.length > 0) {
      setForm((p) => ({ ...p, lost_location_id: locations[0].id }));
    }
  }, [categories, locations, isEditing, form.category_id, form.lost_location_id]);

  const selectedCategory = categories.find((c) => c.id === form.category_id);
  const selectedLocation = locations.find((l) => l.id === form.lost_location_id);

  const checklist = [
    { label: 'Item name & category chosen', done: form.title.trim().length >= 3 && Boolean(form.category_id) },
    { label: 'Description provided (10+ chars)', done: form.description.trim().length >= 10 },
    { label: 'Distinguishing features included', done: form.distinguishing_features.trim().length >= 5 },
    { label: 'Last known campus area selected', done: Boolean(form.lost_location_id) },
  ];
  const readyCount = checklist.filter((c) => c.done).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        reward_info: form.reward_info.trim() || null,
      };
      if (isEditing && id) {
        const updated = await api.updateLostItem(id, payload);
        showToast({ title: 'Lost report updated', tone: 'success' });
        navigate(`/lost/${updated.id}`);
      } else {
        const created = await api.createLostItem(payload);
        showToast({
          title: 'Lost item published',
          description: 'Your report is now live on the Lost Items feed.',
          tone: 'success',
        });
        navigate(`/lost/${created.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit lost report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl grid gap-6 lg:grid-cols-12">
        <div className="skeleton h-[560px] rounded-3xl lg:col-span-8" />
        <div className="skeleton h-96 rounded-3xl lg:col-span-4" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          to="/lost"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Lost Items
        </Link>
        <h1 className="type-display text-[var(--text-primary)]">
          {isEditing ? 'Edit Lost Item Report' : 'Report a Lost Item'}
        </h1>
        <p className="max-w-2xl text-base text-[var(--text-secondary)]">
          Describe what went missing and where you last saw it so finders across campus can recognize it and message you.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm font-medium text-[var(--status-lost-fg)]"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-8">
          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="1"
              title="Item Identity & Reference Photos"
              description="Upload a reference photo if you have one, and classify your missing item."
            />

            <PhotoUploader
              value={form.photo_urls}
              onChange={(urls) => setForm((p) => ({ ...p, photo_urls: urls }))}
              maxFiles={5}
              required={false}
              label="Reference Photos (Optional)"
              helperText="A previous photo or product image helps finders spot your item quickly."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="lst-title" required>
                  Item Name
                </FieldLabel>
                <input
                  id="lst-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  placeholder="e.g. Olive Green Canvas Backpack"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  className="field-control"
                />
                <div className="error-msg">Enter an item name (at least 3 characters).</div>
              </div>

              <div>
                <FieldLabel htmlFor="lst-cat" required>
                  Category
                </FieldLabel>
                <select
                  id="lst-cat"
                  required
                  value={form.category_id}
                  onChange={(e) => setForm((p) => ({ ...p, category_id: e.target.value }))}
                  className="field-control"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="2"
              title="Description & Distinguishing Features"
              description="Share clear traits without posting sensitive numbers like IDs or passwords."
            />

            <div>
              <FieldLabel htmlFor="lst-desc" required>
                Description
              </FieldLabel>
              <textarea
                id="lst-desc"
                rows={3}
                required
                minLength={10}
                placeholder="Describe size, brand, contents, and when you last noticed having it..."
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="field-control min-h-[104px]"
              />
              <div className="error-msg">Please enter a description (at least 10 characters).</div>
            </div>

            <div>
              <FieldLabel htmlFor="lst-features" required>
                Distinguishing Features
              </FieldLabel>
              <textarea
                id="lst-features"
                rows={2}
                required
                minLength={5}
                placeholder="Stickers, scratches, engraving, custom keychain, initials..."
                value={form.distinguishing_features}
                onChange={(e) => setForm((p) => ({ ...p, distinguishing_features: e.target.value }))}
                className="field-control min-h-[84px]"
              />
              <div className="error-msg">Describe at least one distinguishing detail.</div>
            </div>
          </section>

          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="3"
              title="Last Seen Time, Location & Safe Appreciation"
              description="Pinpoint where you may have dropped or left it on campus."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="lst-date" required>
                  Approximate Date Lost
                </FieldLabel>
                <input
                  id="lst-date"
                  type="date"
                  required
                  max={today}
                  value={form.lost_date}
                  onChange={(e) => setForm((p) => ({ ...p, lost_date: e.target.value }))}
                  className="field-control"
                />
              </div>

              <div>
                <FieldLabel htmlFor="lst-loc" required>
                  Campus Area Lost
                </FieldLabel>
                <select
                  id="lst-loc"
                  required
                  value={form.lost_location_id}
                  onChange={(e) => setForm((p) => ({ ...p, lost_location_id: e.target.value }))}
                  className="field-control"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="lst-spot">Specific Area / Room (Optional)</FieldLabel>
              <input
                id="lst-spot"
                type="text"
                placeholder="e.g. Near the second-floor printer or east bleachers"
                value={form.lost_location_detail}
                onChange={(e) => setForm((p) => ({ ...p, lost_location_detail: e.target.value }))}
                className="field-control"
              />
            </div>

            <div className="surface-subtle rounded-2xl p-4 space-y-2">
              <FieldLabel htmlFor="lst-reward">Optional Thank-You / Reward Note</FieldLabel>
              <div className="flex items-start gap-2 text-sm text-[var(--text-secondary)]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-pending-fg)]" aria-hidden="true" />
                <span>
                  Safety guideline: Avoid cash exchanges or off-campus meetups. Meet only at Campus Security Desk or
                  Library Reception.
                </span>
              </div>
              <input
                id="lst-reward"
                type="text"
                maxLength={300}
                placeholder="e.g. Coffee treat at Central Canteen (campus handover only)"
                value={form.reward_info}
                onChange={(e) => setForm((p) => ({ ...p, reward_info: e.target.value }))}
                className="field-control mt-2"
              />
            </div>
          </section>

          <div className="surface-card flex flex-wrap items-center justify-end gap-3 rounded-2xl p-4 sm:p-5">
            <Button variant="secondary" size="lg" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button type="submit" variant="navy" size="lg" loading={submitting}>
              <FileSearch className="h-4 w-4" aria-hidden="true" />
              {isEditing ? 'Save Changes' : 'Publish Lost Report'}
            </Button>
          </div>
        </form>

        {/* Live Preview Sidebar */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
          <div className="surface-card overflow-hidden rounded-3xl">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-5 py-3">
              <p className="text-sm font-bold text-[var(--text-primary)]">Live Campus Card Preview</p>
              <p className="type-caption text-[var(--text-muted)]">How finders see your missing item report</p>
            </div>
            <div className="p-5">
              <div className="surface-grouped overflow-hidden rounded-2xl">
                <div className="relative aspect-[4/3] w-full bg-[var(--bg-subtle)]">
                  {form.photo_urls[0] ? (
                    <img src={form.photo_urls[0]} alt="Preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                      <CategoryIcon icon={selectedCategory?.icon} className="h-10 w-10 opacity-60" />
                      <span className="text-sm">{selectedCategory?.name || 'Category'}</span>
                    </div>
                  )}
                  <div className="absolute left-3 top-3 inline-flex rounded-full bg-[var(--bg-surface)] shadow-xs">
                    <StatusBadge status="available" mode="lost" />
                  </div>
                </div>
                <div className="p-4 space-y-3">
                  <span className="type-caption inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--text-secondary)]">
                    <CategoryIcon icon={selectedCategory?.icon} className="h-3.5 w-3.5" />
                    {selectedCategory?.name || 'Category'}
                  </span>
                  <p className="type-headline line-clamp-1 text-[var(--text-primary)]">
                    {form.title.trim() || 'Item Name Preview'}
                  </p>
                  <p className="line-clamp-2 text-sm text-[var(--text-secondary)]">
                    {form.description.trim() || 'Your missing item description will appear here.'}
                  </p>
                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-sm text-[var(--text-secondary)]">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span className="tabular-nums">Lost {form.lost_date}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>{selectedLocation?.name || 'Campus Location'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="surface-card rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Submission Checklist</h2>
              <span className="tabular-nums type-caption rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 font-semibold text-[var(--text-secondary)]">
                {readyCount} / {checklist.length}
              </span>
            </div>
            <ul className="space-y-2.5">
              {checklist.map((c) => (
                <li key={c.label} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      c.done ? 'text-[var(--status-returned-fg)]' : 'text-[var(--border-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className={c.done ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
                    {c.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
