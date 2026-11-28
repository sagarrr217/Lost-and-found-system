import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useToast } from './ToastContext';
import type {
  Announcement,
  CampusLocation,
  Category,
  ChatMessage,
  Conversation,
  NotificationItem,
  UserProfile,
} from '../types/domain';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  categories: Category[];
  locations: CampusLocation[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  unreadNotifications: number;
  conversations: Conversation[];
  unreadMessages: number;
  isAdmin: boolean;
  refreshUser: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  refreshConversations: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  onRealtimeMessage: (listener: (msg: ChatMessage) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messageListeners] = useState(() => new Set<(msg: ChatMessage) => void>());
  const { showToast } = useToast();

  const refreshMeta = useCallback(async () => {
    try {
      const meta = await api.getMeta();
      setCategories(meta.categories);
      setLocations(meta.locations);
      setAnnouncements(meta.announcements);
    } catch {
      // handled gracefully
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadNotifications(res.unread_count);
    } catch {
      setNotifications([]);
      setUnreadNotifications(0);
    }
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      const convs = await api.getConversations();
      setConversations(convs);
    } catch {
      setConversations([]);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const u = await api.me();
      setUser(u);
      if (u) {
        await Promise.all([refreshNotifications(), refreshConversations()]);
      } else {
        setNotifications([]);
        setUnreadNotifications(0);
        setConversations([]);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshConversations, refreshNotifications]);

  useEffect(() => {
    void refreshMeta();
    void refreshUser();
  }, [refreshMeta, refreshUser]);

  // Real-time WebSocket / Supabase Realtime subscription
  useEffect(() => {
    if (!user) return;
    const unsubscribe = api.subscribeRealtime(user.id, {
      onNotification: (notif) => {
        setNotifications((prev) => {
          if (prev.some((p) => p.id === notif.id)) return prev;
          return [notif, ...prev];
        });
        setUnreadNotifications((c) => c + 1);
        showToast({
          title: notif.title,
          description: notif.message,
          tone: 'info',
        });
      },
      onMessage: (msg) => {
        messageListeners.forEach((fn) => fn(msg));
        void refreshConversations();
      },
      onMessagesRead: () => {
        void refreshConversations();
      },
      onClaimUpdate: () => {
        void refreshNotifications();
      },
    });
    return unsubscribe;
  }, [user, messageListeners, refreshConversations, refreshNotifications, showToast]);

  const markNotificationRead = useCallback(async (id: string) => {
    await api.markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
    );
    setUnreadNotifications((c) => Math.max(0, c - 1));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await api.markAllNotificationsRead();
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at ?? now })));
    setUnreadNotifications(0);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const loggedIn = await api.login(email, password);
      setUser(loggedIn);
      await Promise.all([refreshNotifications(), refreshConversations()]);
      return loggedIn;
    },
    [refreshConversations, refreshNotifications]
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setNotifications([]);
    setUnreadNotifications(0);
    setConversations([]);
  }, []);

  const onRealtimeMessage = useCallback(
    (listener: (msg: ChatMessage) => void) => {
      messageListeners.add(listener);
      return () => {
        messageListeners.delete(listener);
      };
    },
    [messageListeners]
  );

  const unreadMessages = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const isAdmin = Boolean(
    user && (user.admin_role === 'admin' || user.admin_role === 'moderator' || user.role === 'admin' || user.role === 'moderator')
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        categories,
        locations,
        announcements,
        notifications,
        unreadNotifications,
        conversations,
        unreadMessages,
        isAdmin,
        refreshUser,
        refreshMeta,
        refreshNotifications,
        refreshConversations,
        markNotificationRead,
        markAllNotificationsRead,
        login,
        logout,
        onRealtimeMessage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
