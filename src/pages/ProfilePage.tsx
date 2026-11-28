import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Camera, LogOut, Monitor, Moon, Save, Sun } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { VerifiedBadge } from '../components/Badges';
import { Button, FieldLabel } from '../components/ui/Primitives';

export function ProfilePage() {
  const { user, refreshUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [yearOrRole, setYearOrRole] = useState(user?.year_or_role || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatar_url || null);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  if (!user) return null;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const urls = await api.uploadPhotos([file], 'avatars');
      if (urls[0]) {
        setAvatarUrl(urls[0]);
        await api.updateProfile({
          full_name: fullName,
          department,
          year_or_role: yearOrRole,
          avatar_url: urls[0],
        });
        await refreshUser();
        showToast({ title: 'Profile photo updated', tone: 'success' });
      }
    } catch (err) {
      showToast({ title: 'Photo upload failed', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateProfile({
        full_name: fullName,
        department,
        year_or_role: yearOrRole,
        avatar_url: avatarUrl,
      });
      await refreshUser();
      showToast({ title: 'Profile saved', tone: 'success' });
    } catch (err) {
      showToast({ title: 'Could not save profile', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast({ title: 'Signed out', tone: 'info' });
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Profile &amp; Account</h1>
          <p className="mt-1 text-base text-[var(--text-secondary)]">
            Manage your campus identity, theme appearance, and notification preferences.
          </p>
        </div>
        <Button variant="danger-outline" onClick={handleLogout}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign Out
        </Button>
      </div>

      <section className="surface-card rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center gap-6 border-b border-[var(--border-subtle)] pb-6">
          <div className="relative">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#163366] text-2xl font-bold text-white">
              {avatarUrl ? (
                <img src={avatarUrl} alt={user.full_name} className="h-full w-full object-cover" />
              ) : (
                user.full_name.charAt(0).toUpperCase()
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatarUpload}
              className="sr-only"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileRef.current?.click()}
              aria-label="Upload profile photo"
              className="ui-icon-btn absolute -bottom-2 -right-2 rounded-full shadow"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold">{user.full_name}</h2>
              <VerifiedBadge isVerified={user.is_verified} role={user.role} />
            </div>
            <p className="text-base text-[var(--text-secondary)]">
              {user.email} <span className="text-sm text-[var(--text-muted)]">(kept private)</span>
            </p>
            <p className="text-sm font-medium text-[var(--text-muted)]">
              Role: <span className="capitalize">{user.role}</span>
              {user.admin_role ? ` • ${user.admin_role.toUpperCase()} access` : ''}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <FieldLabel htmlFor="prof-name" required>
              Full Name
            </FieldLabel>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="field-control"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="prof-dept" required>
                Department
              </FieldLabel>
              <input
                id="prof-dept"
                type="text"
                required
                minLength={2}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="field-control"
              />
            </div>

            <div>
              <FieldLabel htmlFor="prof-year" required>
                Year / Role Description
              </FieldLabel>
              <input
                id="prof-year"
                type="text"
                required
                minLength={2}
                value={yearOrRole}
                onChange={(e) => setYearOrRole(e.target.value)}
                className="field-control"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="lg" loading={saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Changes
            </Button>
          </div>
        </form>
      </section>

      <section className="surface-card rounded-3xl p-6 space-y-4">
        <h2 className="text-xl font-bold">Theme Preference</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Light mode is enabled by default. Switch between Light, Dark, or follow your device setting.
        </p>
        <div className="grid grid-cols-3 gap-3">
          {[
            { id: 'light' as const, label: 'Light', icon: Sun },
            { id: 'dark' as const, label: 'Dark', icon: Moon },
            { id: 'system' as const, label: 'System', icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`ui-btn ${active ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
          <div>
            <p className="text-base font-bold">Notification Preferences</p>
            <p className="text-sm text-[var(--text-secondary)]">
              Choose which found-item categories and chat alerts trigger notifications.
            </p>
          </div>
          <Link to="/notifications" className="ui-btn ui-btn-secondary">
            <Bell className="h-4 w-4" aria-hidden="true" />
            Manage Alerts
          </Link>
        </div>
      </section>
    </div>
  );
}
