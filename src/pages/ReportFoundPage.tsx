import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BellRing,
  Building2,
  Calendar,
  CheckCircle2,
  Lock,
  MapPin,
  MessageSquare,
  PackageCheck,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CategoryIcon, StatusBadge } from '../components/Badges';
import { PhotoUploader } from '../components/PhotoUploader';
import { Button, FieldLabel, SectionHeader } from '../components/ui/Primitives';
import type { ContactPreference } from '../types/domain';

const CONTACT_OPTIONS: Array<{
  value: ContactPreference;
  title: string;
  desc: string;
  icon: typeof MessageSquare;
}> = [
  {
    value: 'both',
    title: 'In-App Chat & Desk',
    desc: 'Recommended: verify via chat and hand over at a campus desk.',
    icon: ShieldCheck,
  },
  {
    value: 'in_app_chat',
    title: 'In-App Chat Only',
    desc: 'Coordinate directly through private campus messaging.',
    icon: MessageSquare,
  },
  {
    value: 'campus_desk',
    title: 'Campus Desk Only',
    desc: 'Owner collects directly from the desk listed above.',
    icon: Building2,
  },
];

export function ReportFoundPage() {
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
    private_verification_details: '',
    found_date: today,
    found_location_id: '',
    found_location_detail: '',
    current_keeping_location: '',
    collection_instructions: '',
    collection_availability: '',
    contact_preference: 'both' as ContactPreference,
    photo_urls: [] as string[],
  });

  useEffect(() => {
    if (!isEditing || !id) return;
    let active = true;
    api
      .getFoundItem(id)
      .then((item) => {
        if (!active) return;
        setForm({
          title: item.title,
          category_id: item.category_id,
          description: item.description,
          private_verification_details: item.private_verification_details || '',
          found_date: item.found_date,
          found_location_id: item.found_location_id,
          found_location_detail: item.found_location_detail,
          current_keeping_location: item.current_keeping_location,
          collection_instructions: item.collection_instructions,
          collection_availability: item.collection_availability || '',
          contact_preference: item.contact_preference,
          photo_urls: item.photo_urls,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load found item.');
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
    if (!isEditing && !form.found_location_id && locations.length > 0) {
      setForm((p) => ({ ...p, found_location_id: locations[0].id }));
    }
  }, [categories, locations, isEditing, form.category_id, form.found_location_id]);

  const selectedCategory = categories.find((c) => c.id === form.category_id);
  const selectedLocation = locations.find((l) => l.id === form.found_location_id);

  const checklist = [
    { label: 'At least 1 clear item photo uploaded', done: form.photo_urls.length > 0 },
    { label: 'Item name & category selected', done: form.title.trim().length >= 3 && Boolean(form.category_id) },
    { label: 'Public description written (10+ chars)', done: form.description.trim().length >= 10 },
    { label: 'Current collection location specified', done: form.current_keeping_location.trim().length >= 3 },
    { label: 'Collection instructions provided', done: form.collection_instructions.trim().length >= 5 },
  ];
  const readyCount = checklist.filter((c) => c.done).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.photo_urls.length === 0) {
      setError('Please upload at least one clear photo of the found item so its owner can recognize it.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        private_verification_details: form.private_verification_details.trim() || null,
        collection_availability: form.collection_availability.trim() || null,
      };
      if (isEditing && id) {
        const updated = await api.updateFoundItem(id, payload);
        showToast({ title: 'Found item updated', tone: 'success' });
        navigate(`/found/${updated.id}`);
      } else {
        const created = await api.createFoundItem(payload);
        showToast({
          title: 'Found item published',
          description: 'Registered campus users have been alerted so the owner can verify and collect it.',
          tone: 'success',
        });
        navigate(`/found/${created.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl grid gap-6 lg:grid-cols-12">
        <div className="skeleton h-[620px] rounded-3xl lg:col-span-8" />
        <div className="skeleton h-96 rounded-3xl lg:col-span-4" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Link
            to="/found"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Found Items
          </Link>
          <h1 className="type-display text-[var(--text-primary)]">
            {isEditing ? 'Edit Found Item Report' : 'Report a Found Item'}
          </h1>
          <p className="max-w-2xl text-base text-[var(--text-secondary)]">
            Log what you found on campus. Publishing notifies registered students and staff immediately while keeping
            private verification clues secure.
          </p>
        </div>
      </div>

      {!isEditing && (
        <div className="flex items-start gap-3 rounded-2xl border border-[var(--brand-teal)]/25 bg-[var(--brand-teal-soft)] p-4 text-sm text-[var(--status-found-fg)]">
          <BellRing className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold">Automatic Campus Notification</p>
            <p className="mt-0.5">
              When you publish this report, subscribed campus members receive an instant alert with the cover photo,
              item title, and direct link to claim it.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] p-4 text-sm font-medium text-[var(--status-lost-fg)]"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Main Structured Form */}
        <form onSubmit={handleSubmit} className="space-y-6 lg:col-span-8">
          {/* Step 1: Photos & Identity */}
          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="1"
              title="Photos & Item Identity"
              description="Add clear photos and identify what kind of belonging you found."
            />

            <PhotoUploader
              value={form.photo_urls}
              onChange={(urls) => setForm((p) => ({ ...p, photo_urls: urls }))}
              maxFiles={5}
              required
              label="Item Photos (Multiple Supported)"
              helperText="For ID cards or wallets, keep card numbers or barcodes out of public view."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="fnd-title" required>
                  Item Name / Title
                </FieldLabel>
                <input
                  id="fnd-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  placeholder="e.g. Silver Bluetooth Headphones"
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  className="field-control"
                />
                <div className="error-msg">Enter an item title (at least 3 characters).</div>
              </div>

              <div>
                <FieldLabel htmlFor="fnd-cat" required>
                  Category
                </FieldLabel>
                <select
                  id="fnd-cat"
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

          {/* Step 2: Description & Ownership Verification */}
          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="2"
              title="Description & Verification Security"
              description="Separate public appearance from hidden verification clues."
            />

            <div>
              <FieldLabel
                htmlFor="fnd-desc"
                required
                hint="Describe color, brand, and general condition visible to everyone."
                hintId="fnd-desc-hint"
              >
                Public Description
              </FieldLabel>
              <textarea
                id="fnd-desc"
                rows={3}
                required
                minLength={10}
                aria-describedby="fnd-desc-hint"
                placeholder="e.g. Over-ear silver Bluetooth headphones inside a dark hard-shell case..."
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="field-control min-h-[104px]"
              />
              <div className="error-msg">Please enter at least 10 characters describing the item.</div>
            </div>

            <div
              className={`rounded-2xl border p-5 ${
                selectedCategory?.is_sensitive
                  ? 'border-[var(--status-pending-fg)]/35 bg-[var(--status-pending-bg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70'
              }`}
            >
              <div className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                <Lock className="h-4 w-4 text-[var(--status-pending-fg)]" aria-hidden="true" />
                <label htmlFor="fnd-secret">
                  Hidden Verification Details{' '}
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    {selectedCategory?.is_sensitive ? '(Strongly Recommended)' : '(Optional)'}
                  </span>
                </label>
              </div>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Withheld from all public cards and pages. Only you and campus moderators can view this when reviewing
                private claims (e.g., last 4 digits of ID/serial, cards inside wallet, lockscreen photo).
              </p>
              <textarea
                id="fnd-secret"
                rows={2}
                placeholder="e.g. Contains transit pass ending 409, small robotics sticker inside pouch..."
                value={form.private_verification_details}
                onChange={(e) => setForm((p) => ({ ...p, private_verification_details: e.target.value }))}
                className="field-control mt-3 min-h-[84px]"
              />
            </div>
          </section>

          {/* Step 3: Location & Collection Handover */}
          <section className="surface-card rounded-3xl p-6 space-y-6">
            <SectionHeader
              step="3"
              title="Campus Location & Collection Handover"
              description="Let the owner know when and where you found it and how they can safely retrieve it."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="fnd-date" required>
                  Date Found
                </FieldLabel>
                <input
                  id="fnd-date"
                  type="date"
                  required
                  max={today}
                  value={form.found_date}
                  onChange={(e) => setForm((p) => ({ ...p, found_date: e.target.value }))}
                  className="field-control"
                />
              </div>

              <div>
                <FieldLabel htmlFor="fnd-loc" required>
                  Campus Area Found
                </FieldLabel>
                <select
                  id="fnd-loc"
                  required
                  value={form.found_location_id}
                  onChange={(e) => setForm((p) => ({ ...p, found_location_id: e.target.value }))}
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="fnd-spot">Exact Spot Found (Optional)</FieldLabel>
                <input
                  id="fnd-spot"
                  type="text"
                  placeholder="e.g. 2nd Floor Quiet Study Desk #14"
                  value={form.found_location_detail}
                  onChange={(e) => setForm((p) => ({ ...p, found_location_detail: e.target.value }))}
                  className="field-control"
                />
              </div>

              <div>
                <FieldLabel htmlFor="fnd-keep" required>
                  Current Keeping Location
                </FieldLabel>
                <input
                  id="fnd-keep"
                  type="text"
                  required
                  placeholder="e.g. Main Library Reception Desk"
                  value={form.current_keeping_location}
                  onChange={(e) => setForm((p) => ({ ...p, current_keeping_location: e.target.value }))}
                  className="field-control"
                />
                <div className="error-msg">Specify where the item is currently stored for pickup.</div>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="fnd-instructions" required>
                Collection Instructions
              </FieldLabel>
              <textarea
                id="fnd-instructions"
                rows={2}
                required
                minLength={5}
                placeholder="e.g. Submit a private claim and bring your student ID to Library Reception."
                value={form.collection_instructions}
                onChange={(e) => setForm((p) => ({ ...p, collection_instructions: e.target.value }))}
                className="field-control min-h-[84px]"
              />
              <div className="error-msg">Provide clear collection instructions (at least 5 characters).</div>
            </div>

            <div>
              <FieldLabel htmlFor="fnd-avail">Collection Availability / Timing (Optional)</FieldLabel>
              <input
                id="fnd-avail"
                type="text"
                placeholder="e.g. Mon–Fri, 9:00 AM – 5:00 PM"
                value={form.collection_availability}
                onChange={(e) => setForm((p) => ({ ...p, collection_availability: e.target.value }))}
                className="field-control"
              />
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-semibold text-[var(--text-primary)]">
                Contact Preference <span className="ml-1 text-xs font-medium text-[var(--text-muted)]">(required)</span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                {CONTACT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const checked = form.contact_preference === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex min-h-[44px] cursor-pointer flex-col gap-2 rounded-xl border p-4 transition ${
                        checked
                          ? 'border-[var(--brand-teal)] bg-[var(--brand-teal-soft)]/70'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Icon className="h-4 w-4 text-[var(--brand-teal)]" aria-hidden="true" />
                        <input
                          type="radio"
                          name="contact_preference"
                          value={opt.value}
                          checked={checked}
                          onChange={() => setForm((p) => ({ ...p, contact_preference: opt.value }))}
                          className="h-4 w-4 accent-[var(--brand-teal)]"
                        />
                      </div>
                      <span className="text-sm font-bold text-[var(--text-primary)]">{opt.title}</span>
                      <span className="type-caption leading-relaxed text-[var(--text-secondary)]">{opt.desc}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </section>

          {/* Action Bar */}
          <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
            <p id="publish-hint" className="text-sm text-[var(--text-secondary)]">
              {form.photo_urls.length === 0
                ? 'Upload at least 1 photo above before publishing.'
                : 'Ready to publish to the campus Found Items feed.'}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button variant="secondary" size="lg" onClick={() => navigate(-1)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                aria-describedby="publish-hint"
              >
                <PackageCheck className="h-4 w-4" aria-hidden="true" />
                {isEditing ? 'Save Changes' : 'Publish Found Report'}
              </Button>
            </div>
          </div>
        </form>

        {/* Live Card Preview & Checklist Sidebar */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
          <div className="surface-card overflow-hidden rounded-3xl">
            <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-5 py-3">
              <p className="text-sm font-bold text-[var(--text-primary)]">Live Custody Card Preview</p>
              <p className="type-caption text-[var(--text-muted)]">How other campus members see your post</p>
            </div>

            <div className="p-5">
              <div className="surface-grouped overflow-hidden rounded-2xl">
                <div className="relative aspect-[4/3] w-full bg-[var(--bg-subtle)]">
                  {form.photo_urls[0] ? (
                    <img src={form.photo_urls[0]} alt="Preview" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                      <CategoryIcon icon={selectedCategory?.icon} className="h-10 w-10 opacity-60" />
                      <span className="text-sm">Photo preview appears here</span>
                    </div>
                  )}
                  <div className="absolute left-3 top-3 inline-flex rounded-full bg-[var(--bg-surface)] shadow-xs">
                    <StatusBadge status="available" mode="found" />
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="type-caption inline-flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--text-secondary)]">
                      <CategoryIcon icon={selectedCategory?.icon} className="h-3.5 w-3.5" />
                      {selectedCategory?.name || 'Category'}
                    </span>
                    {form.private_verification_details.trim() && (
                      <span className="type-caption inline-flex items-center gap-1 font-semibold text-[var(--status-pending-fg)]">
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Protected
                      </span>
                    )}
                  </div>

                  <p className="type-headline line-clamp-1 text-[var(--text-primary)]">
                    {form.title.trim() || 'Item Title Preview'}
                  </p>
                  <p className="line-clamp-2 text-sm text-[var(--text-secondary)]">
                    {form.description.trim() || 'Your public description will appear here.'}
                  </p>

                  <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-sm text-[var(--text-secondary)]">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span className="tabular-nums">Found {form.found_date}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>{selectedLocation?.name || 'Campus Location'}</span>
                    </div>
                    <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                      <PackageCheck className="h-4 w-4 text-[var(--brand-teal)]" aria-hidden="true" />
                      <span>{form.current_keeping_location.trim() || 'Collection desk'}</span>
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
