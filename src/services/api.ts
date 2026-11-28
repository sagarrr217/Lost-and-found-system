import { isSupabaseConfigured } from './supabaseClient';
import { supabaseProvider } from './supabaseProvider';
import type {
  AdminAnalytics,
  Announcement,
  CampusLocation,
  Category,
  ChatMessage,
  Conversation,
  DashboardSummary,
  FoundItem,
  ItemClaim,
  ItemFilters,
  LostItem,
  ModerationReport,
  NotificationItem,
  NotificationPreferences,
  ReportReason,
  ReportTargetType,
  UserProfile,
} from '../types/domain';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: isFormData
      ? init?.headers
      : {
          'Content-Type': 'application/json',
          ...(init?.headers ?? {}),
        },
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: string }).error)
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, v);
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const backendMode = isSupabaseConfigured ? 'supabase' : 'local-server';

export const api = {
  async me(): Promise<UserProfile | null> {
    if (isSupabaseConfigured) return supabaseProvider.getCurrentUser();
    const res = await request<{ user: UserProfile | null }>('/api/auth/me');
    return res.user;
  },

  async login(email: string, password: string): Promise<UserProfile> {
    if (isSupabaseConfigured) return supabaseProvider.login(email, password);
    const res = await request<{ user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.user;
  },

  async signup(payload: {
    email: string;
    password: string;
    full_name: string;
    department: string;
    year_or_role: string;
    role: 'student' | 'faculty' | 'staff';
  }): Promise<{ user: UserProfile | null; college_domain_verified?: boolean; needsEmailConfirmation?: boolean }> {
    if (isSupabaseConfigured) return supabaseProvider.signup(payload);
    return request('/api/auth/signup', { method: 'POST', body: JSON.stringify(payload) });
  },

  async logout(): Promise<void> {
    if (isSupabaseConfigured) return supabaseProvider.logout();
    await request('/api/auth/logout', { method: 'POST' });
  },

  async forgotPassword(email: string): Promise<{ message: string; preview_reset_token?: string | null }> {
    if (isSupabaseConfigured) return supabaseProvider.forgotPassword(email);
    return request('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
  },

  async resetPassword(token: string, password: string): Promise<{ message: string }> {
    if (isSupabaseConfigured) return supabaseProvider.resetPassword(password);
    return request('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
  },

  async updateProfile(payload: {
    full_name: string;
    department: string;
    year_or_role: string;
    avatar_url?: string | null;
  }): Promise<UserProfile> {
    if (isSupabaseConfigured) return supabaseProvider.updateProfile(payload);
    const res = await request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async uploadPhotos(files: File[], bucket: 'item-photos' | 'avatars' = 'item-photos'): Promise<string[]> {
    if (isSupabaseConfigured) return supabaseProvider.uploadPhotos(files, bucket);
    const formData = new FormData();
    files.forEach((f) => formData.append('photos', f));
    const res = await request<{ urls: string[] }>('/api/uploads', { method: 'POST', body: formData });
    return res.urls;
  },

  async getMeta(): Promise<{ categories: Category[]; locations: CampusLocation[]; announcements: Announcement[] }> {
    if (isSupabaseConfigured) return supabaseProvider.getMeta();
    return request('/api/meta');
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    if (isSupabaseConfigured) return supabaseProvider.getDashboardSummary();
    return request('/api/dashboard/summary');
  },

  async listFoundItems(filters?: ItemFilters & { reporterId?: string }): Promise<FoundItem[]> {
    if (isSupabaseConfigured) return supabaseProvider.listFoundItems(filters);
    const qs = buildQuery({
      search: filters?.search,
      categoryId: filters?.categoryId,
      locationId: filters?.locationId,
      status: filters?.status,
      dateRange: filters?.dateRange,
      dateFrom: filters?.dateFrom,
      dateTo: filters?.dateTo,
      sort: filters?.sort,
      reporterId: filters?.reporterId,
    });
    const res = await request<{ items: FoundItem[] }>(`/api/found-items${qs}`);
    return res.items;
  },

  async getFoundItem(id: string): Promise<FoundItem> {
    if (isSupabaseConfigured) return supabaseProvider.getFoundItem(id);
    const res = await request<{ item: FoundItem }>(`/api/found-items/${id}`);
    return res.item;
  },

  async createFoundItem(payload: {
    title: string;
    category_id: string;
    description: string;
    private_verification_details?: string | null;
    found_date: string;
    found_location_id: string;
    found_location_detail?: string;
    current_keeping_location: string;
    collection_instructions: string;
    collection_availability?: string | null;
    contact_preference: 'in_app_chat' | 'campus_desk' | 'both';
    photo_urls: string[];
  }): Promise<FoundItem> {
    if (isSupabaseConfigured) return supabaseProvider.createFoundItem(payload);
    const res = await request<{ item: FoundItem }>('/api/found-items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.item;
  },

  async updateFoundItem(
    id: string,
    payload: Partial<{
      title: string;
      category_id: string;
      description: string;
      private_verification_details: string | null;
      found_date: string;
      found_location_id: string;
      found_location_detail: string;
      current_keeping_location: string;
      collection_instructions: string;
      collection_availability: string | null;
      contact_preference: 'in_app_chat' | 'campus_desk' | 'both';
      photo_urls: string[];
      status: FoundItem['status'];
      returned_to_user_id: string | null;
      returned_note: string | null;
    }>
  ): Promise<FoundItem> {
    if (isSupabaseConfigured) return supabaseProvider.updateFoundItem(id, payload);
    const res = await request<{ item: FoundItem }>(`/api/found-items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.item;
  },

  async deleteFoundItem(id: string): Promise<void> {
    if (isSupabaseConfigured) return supabaseProvider.deleteFoundItem(id);
    await request(`/api/found-items/${id}`, { method: 'DELETE' });
  },

  async listLostItems(filters?: ItemFilters & { reporterId?: string }): Promise<LostItem[]> {
    if (isSupabaseConfigured) return supabaseProvider.listLostItems(filters);
    const qs = buildQuery({
      search: filters?.search,
      categoryId: filters?.categoryId,
      locationId: filters?.locationId,
      status: filters?.status,
      dateRange: filters?.dateRange,
      dateFrom: filters?.dateFrom,
      dateTo: filters?.dateTo,
      sort: filters?.sort,
      reporterId: filters?.reporterId,
    });
    const res = await request<{ items: LostItem[] }>(`/api/lost-items${qs}`);
    return res.items;
  },

  async getLostItem(id: string): Promise<LostItem> {
    if (isSupabaseConfigured) return supabaseProvider.getLostItem(id);
    const res = await request<{ item: LostItem }>(`/api/lost-items/${id}`);
    return res.item;
  },

  async createLostItem(payload: {
    title: string;
    category_id: string;
    description: string;
    distinguishing_features: string;
    lost_date: string;
    lost_location_id: string;
    lost_location_detail?: string;
    reward_info?: string | null;
    photo_urls?: string[];
  }): Promise<LostItem> {
    if (isSupabaseConfigured) return supabaseProvider.createLostItem(payload);
    const res = await request<{ item: LostItem }>('/api/lost-items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.item;
  },

  async updateLostItem(
    id: string,
    payload: Partial<{
      title: string;
      category_id: string;
      description: string;
      distinguishing_features: string;
      lost_date: string;
      lost_location_id: string;
      lost_location_detail: string;
      reward_info: string | null;
      photo_urls: string[];
      status: LostItem['status'];
    }>
  ): Promise<LostItem> {
    if (isSupabaseConfigured) return supabaseProvider.updateLostItem(id, payload);
    const res = await request<{ item: LostItem }>(`/api/lost-items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.item;
  },

  async deleteLostItem(id: string): Promise<void> {
    if (isSupabaseConfigured) return supabaseProvider.deleteLostItem(id);
    await request(`/api/lost-items/${id}`, { method: 'DELETE' });
  },

  async getClaimsForFoundItem(foundItemId: string): Promise<ItemClaim[]> {
    if (isSupabaseConfigured) return supabaseProvider.getClaimsForFoundItem(foundItemId);
    const res = await request<{ claims: ItemClaim[] }>(`/api/claims/found-item/${foundItemId}`);
    return res.claims;
  },

  async getMyClaims(): Promise<{ submitted: ItemClaim[]; incoming: ItemClaim[] }> {
    if (isSupabaseConfigured) return supabaseProvider.getMyClaims();
    return request('/api/claims/mine');
  },

  async submitClaim(payload: {
    found_item_id: string;
    proof_details: string;
    claimant_note?: string | null;
  }): Promise<ItemClaim> {
    if (isSupabaseConfigured) return supabaseProvider.submitClaim(payload);
    const res = await request<{ claim: ItemClaim }>('/api/claims', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.claim;
  },

  async updateClaim(
    id: string,
    payload: {
      action: 'approve' | 'reject' | 'request_info' | 'answer_question' | 'withdraw';
      verification_question?: string;
      verification_answer?: string;
      reviewer_note?: string;
    }
  ): Promise<ItemClaim> {
    if (isSupabaseConfigured) return supabaseProvider.updateClaim(id, payload);
    const res = await request<{ claim: ItemClaim }>(`/api/claims/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.claim;
  },

  async getConversations(): Promise<Conversation[]> {
    if (isSupabaseConfigured) return supabaseProvider.getConversations();
    const res = await request<{ conversations: Conversation[] }>('/api/conversations');
    return res.conversations;
  },

  async openConversation(payload: {
    item_type: 'found' | 'lost';
    item_id: string;
    target_user_id?: string;
  }): Promise<Conversation> {
    if (isSupabaseConfigured) return supabaseProvider.openConversation(payload);
    const res = await request<{ conversation: Conversation }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.conversation;
  },

  async getConversationMessages(
    conversationId: string,
    markRead = true
  ): Promise<{ conversation: Conversation; messages: ChatMessage[] }> {
    if (isSupabaseConfigured) return supabaseProvider.getConversationMessages(conversationId);
    return request(`/api/conversations/${conversationId}/messages?markRead=${markRead}`);
  },

  async sendMessage(
    conversationId: string,
    payload: {
      body: string;
      message_type?: 'text' | 'collection_details';
      metadata?: { keeping_location?: string; availability?: string; instructions?: string } | null;
    }
  ): Promise<ChatMessage> {
    if (isSupabaseConfigured) return supabaseProvider.sendMessage(conversationId, payload);
    const res = await request<{ message: ChatMessage }>(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.message;
  },

  async markConversationRead(conversationId: string): Promise<void> {
    if (isSupabaseConfigured) return;
    await request(`/api/conversations/${conversationId}/read`, { method: 'PATCH' });
  },

  async toggleBlockConversation(conversationId: string, unblock = false): Promise<Conversation> {
    const res = await request<{ conversation: Conversation }>(`/api/conversations/${conversationId}/block`, {
      method: 'POST',
      body: JSON.stringify({ unblock }),
    });
    return res.conversation;
  },

  async submitModerationReport(payload: {
    target_type: ReportTargetType;
    target_id: string;
    reason: ReportReason;
    details: string;
  }): Promise<{ message: string }> {
    if (isSupabaseConfigured) return supabaseProvider.submitModerationReport(payload);
    return request('/api/reports', { method: 'POST', body: JSON.stringify(payload) });
  },

  async getNotifications(): Promise<{ notifications: NotificationItem[]; unread_count: number }> {
    if (isSupabaseConfigured) return supabaseProvider.getNotifications();
    return request('/api/notifications');
  },

  async markNotificationRead(id: string): Promise<void> {
    if (isSupabaseConfigured) return supabaseProvider.markNotificationRead(id);
    await request(`/api/notifications/${id}/read`, { method: 'PATCH' });
  },

  async markAllNotificationsRead(): Promise<void> {
    if (isSupabaseConfigured) return supabaseProvider.markAllNotificationsRead();
    await request('/api/notifications/mark-all-read', { method: 'POST' });
  },

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    if (isSupabaseConfigured) return supabaseProvider.getNotificationPreferences();
    const res = await request<{ preferences: NotificationPreferences }>('/api/notifications/preferences');
    return res.preferences;
  },

  async updateNotificationPreferences(
    payload: Omit<NotificationPreferences, 'user_id' | 'updated_at'>
  ): Promise<NotificationPreferences> {
    if (isSupabaseConfigured) return supabaseProvider.updateNotificationPreferences(payload);
    const res = await request<{ preferences: NotificationPreferences }>('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return res.preferences;
  },

  async getAdminAnalytics(): Promise<AdminAnalytics> {
    if (isSupabaseConfigured) return supabaseProvider.getAdminAnalytics();
    return request('/api/admin/analytics');
  },

  async getAdminUsers(): Promise<UserProfile[]> {
    if (isSupabaseConfigured) return supabaseProvider.getAdminUsers();
    const res = await request<{ users: UserProfile[] }>('/api/admin/users');
    return res.users;
  },

  async updateAdminUser(
    id: string,
    payload: Partial<{
      is_verified: boolean;
      is_suspended: boolean;
      suspension_reason: string | null;
      admin_role: 'admin' | 'moderator' | null;
    }>
  ): Promise<UserProfile> {
    const res = await request<{ user: UserProfile }>(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.user;
  },

  async getAdminItems(): Promise<{ found_items: FoundItem[]; lost_items: LostItem[] }> {
    return request('/api/admin/items');
  },

  async moderateItem(
    itemType: 'found' | 'lost',
    id: string,
    action: 'clear_flag' | 'archive' | 'restore' | 'remove'
  ): Promise<void> {
    await request(`/api/admin/items/${itemType}/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
  },

  async getAdminReports(): Promise<ModerationReport[]> {
    if (isSupabaseConfigured) return supabaseProvider.getAdminReports();
    const res = await request<{ reports: ModerationReport[] }>('/api/admin/reports');
    return res.reports;
  },

  async updateAdminReport(
    id: string,
    payload: { status: ModerationReport['status']; resolution_note?: string }
  ): Promise<void> {
    await request(`/api/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },

  async getAdminCategories(): Promise<Category[]> {
    const res = await request<{ categories: Category[] }>('/api/admin/categories');
    return res.categories;
  },

  async createCategory(payload: { name: string; icon: string; is_sensitive: boolean; is_active: boolean }) {
    return request('/api/admin/categories', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateCategory(
    id: string,
    payload: Partial<{ name: string; icon: string; is_sensitive: boolean; is_active: boolean }>
  ) {
    return request(`/api/admin/categories/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },

  async getAdminLocations(): Promise<CampusLocation[]> {
    const res = await request<{ locations: CampusLocation[] }>('/api/admin/locations');
    return res.locations;
  },

  async createLocation(payload: { name: string; building_code: string; zone: string; is_active: boolean }) {
    return request('/api/admin/locations', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateLocation(
    id: string,
    payload: Partial<{ name: string; building_code: string; zone: string; is_active: boolean }>
  ) {
    return request(`/api/admin/locations/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },

  async getAdminAnnouncements(): Promise<Announcement[]> {
    const res = await request<{ announcements: Announcement[] }>('/api/admin/announcements');
    return res.announcements;
  },

  async createAnnouncement(payload: {
    title: string;
    body: string;
    severity: 'info' | 'warning' | 'success';
    is_active: boolean;
  }) {
    return request('/api/admin/announcements', { method: 'POST', body: JSON.stringify(payload) });
  },

  async updateAnnouncement(
    id: string,
    payload: Partial<{ title: string; body: string; severity: 'info' | 'warning' | 'success'; is_active: boolean }>
  ) {
    return request(`/api/admin/announcements/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
  },

  async deleteAnnouncement(id: string) {
    return request(`/api/admin/announcements/${id}`, { method: 'DELETE' });
  },

  subscribeRealtime(
    userId: string,
    handlers: {
      onNotification?: (n: NotificationItem) => void;
      onMessage?: (m: ChatMessage) => void;
      onMessagesRead?: (info: { conversation_id: string; reader_id: string }) => void;
      onClaimUpdate?: (c: ItemClaim) => void;
    }
  ): () => void {
    if (isSupabaseConfigured) {
      return supabaseProvider.subscribeRealtime(userId, handlers);
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let socket: WebSocket | null = null;
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      socket = new WebSocket(wsUrl);

      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as { type: string; payload: unknown };
          if (parsed.type === 'notification:new') {
            handlers.onNotification?.(parsed.payload as NotificationItem);
          } else if (parsed.type === 'message:new') {
            handlers.onMessage?.(parsed.payload as ChatMessage);
          } else if (parsed.type === 'messages:read') {
            handlers.onMessagesRead?.(parsed.payload as { conversation_id: string; reader_id: string });
          } else if (parsed.type === 'claim:updated') {
            handlers.onClaimUpdate?.(parsed.payload as ItemClaim);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        socket.close();
      }
    };
  },
};
