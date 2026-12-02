import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  FileSearch,
  FolderKanban,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PackageCheck,
  PlusCircle,
  Search,
  ShieldAlert,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { VerifiedBadge } from './Badges';
import { Button } from './ui/Primitives';

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto mt-16 max-w-lg surface-card rounded-2xl p-8 text-center">
          <h1 className="type-title text-[var(--text-primary)]">Something went wrong</h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">{this.state.message}</p>
          <Button
            className="mt-6"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.href = '/';
            }}
          >
            Return Home
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function AppLayout() {
  const {
    user,
    isAdmin,
    notifications,
    unreadNotifications,
    unreadMessages,
    markNotificationRead,
    markAllNotificationsRead,
    logout,
  } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const notifBtnRef = useRef<HTMLButtonElement>(null);

  const campusName = import.meta.env.VITE_CAMPUS_NAME || 'Crestview University';

  useEffect(() => {
    if (!notifOpen && !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notifOpen) {
          setNotifOpen(false);
          notifBtnRef.current?.focus();
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen, mobileMenuOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm font-semibold transition duration-150 ${
      isActive
        ? 'bg-[var(--brand-teal-soft)] text-[var(--brand-teal)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
    }`;

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/');
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Floating Liquid Glass Navigation */}
      <header className="liquid-glass sticky top-0 z-[var(--z-sticky)] border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
          <Link
            to="/"
            className="flex min-w-0 shrink items-center gap-1.5 whitespace-nowrap rounded-xl py-1 hover:opacity-90 sm:shrink-0 sm:gap-2.5"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--btn-navy-bg)] text-white shadow-xs sm:h-9 sm:w-9">
              <Compass className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <span className="block truncate whitespace-nowrap text-sm font-bold tracking-tight text-[var(--text-primary)] sm:text-base">
                Campus Lost &amp; Found
              </span>
              <span className="type-caption hidden whitespace-nowrap font-medium text-[var(--text-muted)] sm:block">
                {campusName}
              </span>
            </div>
          </Link>

          {/* Primary Desktop Nav */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 xl:flex">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/found" className={navLinkClass}>
              Found
            </NavLink>
            <NavLink to="/lost" className={navLinkClass}>
              Lost
            </NavLink>
            {user && (
              <>
                <NavLink to="/my-reports" className={navLinkClass}>
                  My Reports
                </NavLink>
                <NavLink to="/messages" className={navLinkClass}>
                  <span>Messages</span>
                  {unreadMessages > 0 && (
                    <span className="tabular-nums type-caption rounded-full bg-[var(--btn-primary-bg)] px-2 py-0.5 font-bold text-[var(--btn-primary-fg)]">
                      {unreadMessages > 99 ? '99+' : unreadMessages}
                    </span>
                  )}
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" className={navLinkClass}>
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    Admin
                  </NavLink>
                )}
              </>
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link to="/report-found" className="ui-btn ui-btn-primary hidden whitespace-nowrap px-3 sm:inline-flex">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Found
            </Link>
            <Link to="/report-lost" className="ui-btn ui-btn-secondary hidden whitespace-nowrap px-3 md:inline-flex">
              Report Lost
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="ui-icon-btn"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>

            {user ? (
              <>
                {/* Notifications dropdown */}
                <div className="relative">
                  <button
                    ref={notifBtnRef}
                    type="button"
                    onClick={() => setNotifOpen((o) => !o)}
                    aria-label={`Open notifications (${unreadNotifications} unread)`}
                    aria-expanded={notifOpen}
                    className="ui-icon-btn relative"
                  >
                    <Bell className="h-5 w-5" aria-hidden="true" />
                    {unreadNotifications > 0 && (
                      <span className="tabular-nums type-caption absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--btn-danger-bg)] px-1.5 font-bold text-white">
                        {unreadNotifications > 99 ? '99+' : unreadNotifications}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-[var(--z-dropdown)]"
                        onClick={() => setNotifOpen(false)}
                        aria-hidden="true"
                      />
                      <div
                        role="dialog"
                        aria-label="Recent notifications"
                        className="liquid-glass-elevated animate-dropdown fixed inset-x-4 top-[4.5rem] z-[var(--z-popover)] overflow-hidden rounded-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96"
                      >
                        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
                          <span className="text-sm font-bold text-[var(--text-primary)]">Notifications</span>
                          <div className="flex items-center gap-1">
                            {unreadNotifications > 0 && (
                              <button
                                type="button"
                                onClick={() => void markAllNotificationsRead()}
                                className="ui-btn ui-btn-ghost px-2.5 text-xs text-[var(--brand-teal)]"
                              >
                                Mark all read
                              </button>
                            )}
                            <Link
                              to="/notifications"
                              onClick={() => setNotifOpen(false)}
                              className="ui-btn ui-btn-ghost px-2.5 text-xs"
                            >
                              See all
                            </Link>
                          </div>
                        </div>

                        <div className="max-h-96 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                          {notifications.length === 0 ? (
                            <p className="p-6 text-center text-sm text-[var(--text-muted)]">
                              You are all caught up. Found item alerts will appear here.
                            </p>
                          ) : (
                            notifications.slice(0, 6).map((n) => (
                              <div
                                key={n.id}
                                className={`flex gap-3 p-4 transition ${
                                  n.is_read ? '' : 'bg-[var(--brand-teal-soft)]/50'
                                }`}
                              >
                                {n.item_photo_url ? (
                                  <img
                                    src={n.item_photo_url}
                                    alt={n.item_title || 'Item'}
                                    className="h-14 w-14 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                                  />
                                ) : (
                                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--brand-teal)]">
                                    <Bell className="h-5 w-5" aria-hidden="true" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="line-clamp-1 text-sm font-bold text-[var(--text-primary)]">
                                      {n.title}
                                    </p>
                                    {!n.is_read && (
                                      <span className="type-caption shrink-0 rounded-md bg-[var(--btn-primary-bg)] px-2 py-0.5 font-semibold text-[var(--btn-primary-fg)]">
                                        New
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                                    {n.message}
                                  </p>
                                  <div className="mt-3 flex items-center gap-2">
                                    <Link
                                      to={n.action_url}
                                      onClick={() => {
                                        if (!n.is_read) void markNotificationRead(n.id);
                                        setNotifOpen(false);
                                      }}
                                      className="ui-btn ui-btn-primary px-3 text-xs"
                                    >
                                      View Item
                                    </Link>
                                    {!n.is_read && (
                                      <button
                                        type="button"
                                        onClick={() => void markNotificationRead(n.id)}
                                        className="ui-btn ui-btn-ghost px-3 text-xs"
                                      >
                                        Mark read
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Profile pill */}
                <Link
                  to="/profile"
                  className="hidden min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-sm font-semibold transition hover:bg-[var(--bg-subtle)] sm:flex"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--btn-navy-bg)] text-xs font-bold text-white">
                    {user.avatar_url ? (
                      <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
                    ) : (
                      <span>{user.full_name.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                  <span className="max-w-[84px] truncate">{user.full_name}</span>
                  <VerifiedBadge isVerified={user.is_verified} role={user.role} compact />
                </Link>
              </>
            ) : (
              <Link to="/login" className="ui-btn ui-btn-navy whitespace-nowrap">
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign In
              </Link>
            )}

            {/* Mobile / Tablet menu toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((o) => !o)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="ui-icon-btn xl:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Drawer */}
        {mobileMenuOpen && (
          <div className="liquid-glass-elevated animate-dropdown border-x-0 border-b px-4 py-4 xl:hidden">
            <div className="grid gap-2">
              <Link
                to="/report-found"
                onClick={() => setMobileMenuOpen(false)}
                className="ui-btn ui-btn-primary ui-btn-lg w-full"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                Report Found Item
              </Link>
              <Link
                to="/report-lost"
                onClick={() => setMobileMenuOpen(false)}
                className="ui-btn ui-btn-secondary ui-btn-lg w-full"
              >
                Report Lost Item
              </Link>
              <hr className="my-2 border-[var(--border-subtle)]" />
              <NavLink to="/" end onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                <Home className="h-4 w-4" aria-hidden="true" /> Home
              </NavLink>
              <NavLink to="/found" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                <PackageCheck className="h-4 w-4" aria-hidden="true" /> Found Items
              </NavLink>
              <NavLink to="/lost" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                <Search className="h-4 w-4" aria-hidden="true" /> Lost Items
              </NavLink>
              {user && (
                <>
                  <NavLink to="/my-reports" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                    <FolderKanban className="h-4 w-4" aria-hidden="true" /> My Reports
                  </NavLink>
                  <NavLink to="/messages" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    <span>Messages</span>
                    <span className="tabular-nums ml-auto text-xs text-[var(--text-muted)]">({unreadMessages})</span>
                  </NavLink>
                  <NavLink to="/notifications" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                    <Bell className="h-4 w-4" aria-hidden="true" />
                    <span>Notifications</span>
                    <span className="tabular-nums ml-auto text-xs text-[var(--text-muted)]">
                      ({unreadNotifications})
                    </span>
                  </NavLink>
                  <NavLink to="/profile" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                    <User className="h-4 w-4" aria-hidden="true" /> Profile &amp; Preferences
                  </NavLink>
                  {isAdmin && (
                    <NavLink to="/admin" onClick={() => setMobileMenuOpen(false)} className={navLinkClass}>
                      <ShieldAlert className="h-4 w-4" aria-hidden="true" /> Admin Panel
                    </NavLink>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="ui-btn ui-btn-danger-outline mt-2 justify-start"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" /> Sign Out
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-6 sm:px-6 xl:pb-12 xl:pt-8">
        <AppErrorBoundary>
          <Outlet />
        </AppErrorBoundary>
      </main>

      {/* Footer */}
      <footer className="hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-6 text-sm text-[var(--text-muted)] xl:block">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6">
          <p>
            Campus Lost &amp; Found — {campusName}. Safe handovers at Security Desk Room 102, Library Reception, and Student Union.
          </p>
          <div className="flex items-center gap-2 font-medium">
            <Link to="/found" className="inline-flex min-h-[44px] items-center rounded-lg px-3 hover:text-[var(--text-primary)]">
              Found Feed
            </Link>
            <Link to="/lost" className="inline-flex min-h-[44px] items-center rounded-lg px-3 hover:text-[var(--text-primary)]">
              Lost Feed
            </Link>
            <Link to="/notifications" className="inline-flex min-h-[44px] items-center rounded-lg px-3 hover:text-[var(--text-primary)]">
              Alerts
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile & Tablet Floating Liquid Glass Bottom Navigation Bar (5 Distinct Icons) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="liquid-glass fixed inset-x-0 bottom-0 z-[var(--z-fixed)] grid grid-cols-5 border-x-0 border-b-0 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom,0px))] xl:hidden"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `type-caption flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 font-semibold transition ${
              isActive ? 'text-[var(--brand-teal)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <Home className="h-5 w-5" aria-hidden="true" />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/found"
          className={({ isActive }) =>
            `type-caption flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 font-semibold transition ${
              isActive ? 'text-[var(--brand-teal)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <PackageCheck className="h-5 w-5" aria-hidden="true" />
          <span>Found</span>
        </NavLink>
        <NavLink
          to="/lost"
          className={({ isActive }) =>
            `type-caption flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 font-semibold transition ${
              isActive ? 'text-[var(--brand-teal)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <FileSearch className="h-5 w-5" aria-hidden="true" />
          <span>Lost</span>
        </NavLink>
        <NavLink
          to={user ? '/messages' : '/login'}
          className={({ isActive }) =>
            `type-caption relative flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 font-semibold transition ${
              isActive ? 'text-[var(--brand-teal)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <MessageSquare className="h-5 w-5" aria-hidden="true" />
          <span>Chat</span>
          {unreadMessages > 0 && (
            <span className="tabular-nums type-caption absolute right-2 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--btn-primary-bg)] px-1 font-bold text-[var(--btn-primary-fg)]">
              {unreadMessages > 99 ? '99+' : unreadMessages}
            </span>
          )}
        </NavLink>
        <NavLink
          to={user ? '/profile' : '/login'}
          className={({ isActive }) =>
            `type-caption flex min-h-[44px] flex-col items-center justify-center gap-1 py-1 font-semibold transition ${
              isActive ? 'text-[var(--brand-teal)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <User className="h-5 w-5" aria-hidden="true" />
          <span>{user ? 'Profile' : 'Sign In'}</span>
        </NavLink>
      </nav>
    </div>
  );
}
