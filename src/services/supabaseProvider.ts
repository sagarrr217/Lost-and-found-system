import { supabase } from './supabaseClient';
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

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase client is not configured.');
  }
  return supabase;
}

const FOUND_SELECT = `*, reporter:public_profiles!reporter_id(id, full_name, avatar_url, department, year_or_role, role, is_verified),
  category:categories!category_id(id, name, slug, icon, is_sensitive, is_active, sort_order),
  found_location:campus_locations!found_location_id(id, name, building_code, zone, is_active)`;

const LOST_SELECT = `*, reporter:public_profiles!reporter_id(id, full_name, avatar_url, department, year_or_role, role, is_verified),
  category:categories!category_id(id, name, slug, icon, is_sensitive, is_active, sort_order),
  lost_location:campus_locations!lost_location_id(id, name, building_code, zone, is_active)`;

function refCode(prefix: 'FND' | 'LST') {
  return `${prefix}-${Math.floor(1100 + Math.random() * 8800)}`;
}

export const supabaseProvider = {
  async getCurrentUser(): Promise<UserProfile | null> {
    const sb = requireClient();
    const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
    if (sessionErr || !sessionData.session) return null;

    const uid = sessionData.session.user.id;
    const { data: profile, error } = await sb
      .from('profiles')
      .select('id, email, full_name, avatar_url, department, year_or_role, role, is_verified, is_suspended, suspension_reason, created_at')
      .eq('id', uid)
      .maybeSingle();

    if (error || !profile) return null;

    const { data: adminRow } = await sb.from('admin_roles').select('role').eq('user_id', uid).maybeSingle();
    return {
      ...profile,
      admin_role: (adminRow?.role as 'admin' | 'moderator') ?? null,
    } as UserProfile;
  },

  async login(email: string, password: string): Promise<UserProfile> {
    const sb = requireClient();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const user = await this.getCurrentUser();
    if (!user) throw new Error('Profile record not found.');
    if (user.is_suspended) {
      await sb.auth.signOut();
      throw new Error(`Account suspended${user.suspension_reason ? `: ${user.suspension_reason}` : '.'}`);
    }
    return user;
  },

  async signup(payload: {
    email: string;
    password: string;
    full_name: string;
    department: string;
    year_or_role: string;
    role: 'student' | 'faculty' | 'staff';
  }): Promise<{ user: UserProfile | null; needsEmailConfirmation?: boolean }> {
    const sb = requireClient();
    const { data, error } = await sb.auth.signUp({
      email: payload.email,
      password: payload.password,
      options: {
        data: {
          full_name: payload.full_name,
          department: payload.department,
          year_or_role: payload.year_or_role,
          role: payload.role,
        },
      },
    });
    if (error) throw new Error(error.message);
    if (!data.session) return { user: null, needsEmailConfirmation: true };
    return { user: await this.getCurrentUser() };
  },

  async logout(): Promise<void> {
    const sb = requireClient();
    const { error } = await sb.auth.signOut();
    if (error) throw new Error(error.message);
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    const sb = requireClient();
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw new Error(error.message);
    return { message: 'Password reset instructions have been sent to your campus email.' };
  },

  async resetPassword(password: string): Promise<{ message: string }> {
    const sb = requireClient();
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw new Error(error.message);
    return { message: 'Password updated successfully.' };
  },

  async updateProfile(payload: {
    full_name: string;
    department: string;
    year_or_role: string;
    avatar_url?: string | null;
  }): Promise<UserProfile> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');

    const { error } = await sb
      .from('profiles')
      .update({
        full_name: payload.full_name,
        department: payload.department,
        year_or_role: payload.year_or_role,
        avatar_url: payload.avatar_url,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userData.user.id);

    if (error) throw new Error(error.message);
    const updated = await this.getCurrentUser();
    if (!updated) throw new Error('Failed to reload profile.');
    return updated;
  },

  async uploadPhotos(files: File[], bucket: 'item-photos' | 'avatars' = 'item-photos'): Promise<string[]> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Please sign in to upload images.');

    const urls: string[] = [];
    for (const file of files) {
      const ext = file.name.split('.').pop() || 'jpg';
      const filePath = `${userData.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from(bucket).upload(filePath, file, { upsert: false });
      if (error) throw new Error(error.message);
      const { data: signed, error: signErr } = await sb.storage.from(bucket).createSignedUrl(filePath, 60 * 60 * 24 * 7);
      if (signErr || !signed) throw new Error(signErr?.message || 'Unable to generate signed image URL.');
      urls.push(signed.signedUrl);
    }
    return urls;
  },

  async getMeta(): Promise<{ categories: Category[]; locations: CampusLocation[]; announcements: Announcement[] }> {
    const sb = requireClient();
    const [{ data: categories, error: cErr }, { data: locations, error: lErr }, { data: announcements, error: aErr }] =
      await Promise.all([
        sb.from('categories').select('id, name, slug, icon, is_sensitive, is_active, sort_order').eq('is_active', true).order('sort_order'),
        sb.from('campus_locations').select('id, name, building_code, zone, is_active').eq('is_active', true).order('name'),
        sb.from('announcements').select('id, author_id, title, body, severity, is_active, expires_at, created_at').eq('is_active', true).order('created_at', { ascending: false }),
      ]);
    if (cErr) throw new Error(cErr.message);
    if (lErr) throw new Error(lErr.message);
    if (aErr) throw new Error(aErr.message);
    return {
      categories: (categories ?? []) as Category[],
      locations: (locations ?? []) as CampusLocation[],
      announcements: (announcements ?? []) as Announcement[],
    };
  },

  async getDashboardSummary(): Promise<DashboardSummary> {
    const sb = requireClient();
    const [{ data: fItems, error: fErr }, { data: lItems, error: lErr }] = await Promise.all([
      sb.from('found_items').select('id, status, created_at'),
      sb.from('lost_items').select('id, status, created_at'),
    ]);
    if (fErr) throw new Error(fErr.message);
    if (lErr) throw new Error(lErr.message);

    const found = fItems ?? [];
    const lost = lItems ?? [];
    const availableForCollection = found.filter((i) => i.status === 'available' || i.status === 'claim_pending').length;
    const activeLostCount = lost.filter((i) => i.status === 'available' || i.status === 'claim_pending').length;
    const returned =
      found.filter((i) => i.status === 'returned').length + lost.filter((i) => i.status === 'returned').length;
    const total = found.length + lost.length;
    const cutoff = Date.now() - 7 * 86400_000;
    const recent7d = [...found, ...lost].filter((i) => new Date(i.created_at).getTime() >= cutoff).length;

    return {
      total_reported: total,
      available_for_collection: availableForCollection,
      successfully_returned: returned,
      active_lost_count: activeLostCount,
      active_found_count: availableForCollection,
      recent_reports_7d: recent7d,
      return_rate_percent: total > 0 ? Math.round((returned / total) * 100) : 0,
    };
  },

  async listFoundItems(filters?: ItemFilters & { reporterId?: string }): Promise<FoundItem[]> {
    const sb = requireClient();
    let query = sb.from('found_items').select(FOUND_SELECT);
    if (filters?.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters?.locationId) query = query.eq('found_location_id', filters.locationId);
    if (filters?.reporterId) query = query.eq('reporter_id', filters.reporterId);
    if (filters?.status === 'active') query = query.in('status', ['available', 'claim_pending']);
    else if (filters?.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters?.search) query = query.ilike('title', `%${filters.search}%`);
    query = query.order('created_at', { ascending: filters?.sort === 'oldest' });

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []).map((row: Record<string, unknown>) => ({
      ...(row as unknown as FoundItem),
      has_private_verification: false,
    }));
  },

  async getFoundItem(id: string): Promise<FoundItem> {
    const sb = requireClient();
    const { data, error } = await sb.from('found_items').select(FOUND_SELECT).eq('id', id).single();
    if (error) throw new Error(error.message);
    const { data: secret } = await sb
      .from('found_item_secrets')
      .select('private_verification_details')
      .eq('found_item_id', id)
      .maybeSingle();

    return {
      ...(data as unknown as FoundItem),
      private_verification_details: secret?.private_verification_details ?? null,
      has_private_verification: Boolean(secret?.private_verification_details),
    };
  },

  async createFoundItem(payload: Record<string, unknown>): Promise<FoundItem> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const { private_verification_details, ...rest } = payload;
    const { data, error } = await sb
      .from('found_items')
      .insert({ ...rest, reporter_id: userData.user.id, reference_code: refCode('FND') })
      .select(FOUND_SELECT)
      .single();
    if (error) throw new Error(error.message);
    if (private_verification_details) {
      await sb.from('found_item_secrets').insert({
        found_item_id: data.id,
        reporter_id: userData.user.id,
        private_verification_details: String(private_verification_details),
      });
    }
    return data as unknown as FoundItem;
  },

  async updateFoundItem(id: string, payload: Record<string, unknown>): Promise<FoundItem> {
    const sb = requireClient();
    const { private_verification_details, ...rest } = payload;
    const { data, error } = await sb
      .from('found_items')
      .update({ ...rest, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(FOUND_SELECT)
      .single();
    if (error) throw new Error(error.message);
    if (private_verification_details !== undefined) {
      await sb.from('found_item_secrets').upsert({
        found_item_id: id,
        reporter_id: data.reporter_id,
        private_verification_details: String(private_verification_details || ''),
      });
    }
    return data as unknown as FoundItem;
  },

  async deleteFoundItem(id: string): Promise<void> {
    const sb = requireClient();
    const { error } = await sb.from('found_items').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async listLostItems(filters?: ItemFilters & { reporterId?: string }): Promise<LostItem[]> {
    const sb = requireClient();
    let query = sb.from('lost_items').select(LOST_SELECT);
    if (filters?.categoryId) query = query.eq('category_id', filters.categoryId);
    if (filters?.locationId) query = query.eq('lost_location_id', filters.locationId);
    if (filters?.reporterId) query = query.eq('reporter_id', filters.reporterId);
    if (filters?.status === 'active') query = query.in('status', ['available', 'claim_pending']);
    else if (filters?.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters?.search) query = query.ilike('title', `%${filters.search}%`);
    query = query.order('created_at', { ascending: filters?.sort === 'oldest' });

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as LostItem[];
  },

  async getLostItem(id: string): Promise<LostItem> {
    const sb = requireClient();
    const { data, error } = await sb.from('lost_items').select(LOST_SELECT).eq('id', id).single();
    if (error) throw new Error(error.message);
    return data as unknown as LostItem;
  },

  async createLostItem(payload: Record<string, unknown>): Promise<LostItem> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const { data, error } = await sb
      .from('lost_items')
      .insert({ ...payload, reporter_id: userData.user.id, reference_code: refCode('LST') })
      .select(LOST_SELECT)
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as LostItem;
  },

  async updateLostItem(id: string, payload: Record<string, unknown>): Promise<LostItem> {
    const sb = requireClient();
    const { data, error } = await sb
      .from('lost_items')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select(LOST_SELECT)
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as LostItem;
  },

  async deleteLostItem(id: string): Promise<void> {
    const sb = requireClient();
    const { error } = await sb.from('lost_items').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async getClaimsForFoundItem(foundItemId: string): Promise<ItemClaim[]> {
    const sb = requireClient();
    const { data, error } = await sb
      .from('item_claims')
      .select('*, claimant:public_profiles!claimant_id(id, full_name, avatar_url, department, year_or_role, role, is_verified)')
      .eq('found_item_id', foundItemId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as ItemClaim[];
  },

  async getMyClaims(): Promise<{ submitted: ItemClaim[]; incoming: ItemClaim[] }> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return { submitted: [], incoming: [] };
    const { data, error } = await sb
      .from('item_claims')
      .select('*, claimant:public_profiles!claimant_id(id, full_name, avatar_url, department, year_or_role, role, is_verified)')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    const all = (data ?? []) as unknown as ItemClaim[];
    return {
      submitted: all.filter((c) => c.claimant_id === userData.user!.id),
      incoming: all.filter((c) => c.claimant_id !== userData.user!.id),
    };
  },

  async submitClaim(payload: { found_item_id: string; proof_details: string; claimant_note?: string | null }): Promise<ItemClaim> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const { data, error } = await sb
      .from('item_claims')
      .insert({ ...payload, claimant_id: userData.user.id })
      .select('*, claimant:public_profiles!claimant_id(id, full_name, avatar_url, department, year_or_role, role, is_verified)')
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as ItemClaim;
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
    const sb = requireClient();
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (payload.action === 'approve') {
      updates.status = 'approved';
      updates.reviewer_note = payload.reviewer_note ?? 'Ownership verified.';
    } else if (payload.action === 'reject') {
      updates.status = 'rejected';
      updates.reviewer_note = payload.reviewer_note ?? 'Verification details did not match.';
    } else if (payload.action === 'request_info') {
      updates.status = 'needs_info';
      updates.verification_question = payload.verification_question;
    } else if (payload.action === 'answer_question') {
      updates.status = 'pending';
      updates.verification_answer = payload.verification_answer;
    } else if (payload.action === 'withdraw') {
      updates.status = 'withdrawn';
    }
    const { data, error } = await sb
      .from('item_claims')
      .update(updates)
      .eq('id', id)
      .select('*, claimant:public_profiles!claimant_id(id, full_name, avatar_url, department, year_or_role, role, is_verified)')
      .single();
    if (error) throw new Error(error.message);
    return data as unknown as ItemClaim;
  },

  async getNotifications(): Promise<{ notifications: NotificationItem[]; unread_count: number }> {
    const sb = requireClient();
    const { data, error } = await sb
      .from('notifications')
      .select('id, user_id, type, title, message, item_type, item_id, item_title, item_photo_url, action_url, is_read, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const items = (data ?? []) as NotificationItem[];
    return { notifications: items, unread_count: items.filter((n) => !n.is_read).length };
  },

  async markNotificationRead(id: string): Promise<void> {
    const sb = requireClient();
    const { error } = await sb.from('notifications').update({ is_read: true, read_at: new Date().toISOString() }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async markAllNotificationsRead(): Promise<void> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) return;
    const { error } = await sb
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userData.user.id)
      .eq('is_read', false);
    if (error) throw new Error(error.message);
  },

  async getNotificationPreferences(): Promise<NotificationPreferences> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');
    const { data, error } = await sb
      .from('notification_preferences')
      .select('user_id, found_item_alerts, message_alerts, claim_alerts, status_alerts, watched_category_ids, updated_at')
      .eq('user_id', userData.user.id)
      .single();
    if (error) throw new Error(error.message);
    return data as NotificationPreferences;
  },

  async updateNotificationPreferences(payload: Omit<NotificationPreferences, 'user_id' | 'updated_at'>): Promise<NotificationPreferences> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Not authenticated.');
    const { data, error } = await sb
      .from('notification_preferences')
      .upsert({ user_id: userData.user.id, ...payload, updated_at: new Date().toISOString() })
      .select('user_id, found_item_alerts, message_alerts, claim_alerts, status_alerts, watched_category_ids, updated_at')
      .single();
    if (error) throw new Error(error.message);
    return data as NotificationPreferences;
  },

  async getConversations(): Promise<Conversation[]> {
    const sb = requireClient();
    const { data, error } = await sb.from('conversations').select('*').order('last_message_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Conversation[];
  },

  async openConversation(payload: { item_type: 'found' | 'lost'; item_id: string; target_user_id?: string }): Promise<Conversation> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const table = payload.item_type === 'found' ? 'found_items' : 'lost_items';
    const { data: item, error: itemErr } = await sb.from(table).select('id, reporter_id').eq('id', payload.item_id).single();
    if (itemErr || !item) throw new Error('Item not found.');
    const otherId = userData.user.id === item.reporter_id && payload.target_user_id ? payload.target_user_id : item.reporter_id;
    const col = payload.item_type === 'found' ? 'found_item_id' : 'lost_item_id';
    const { data: existing } = await sb.from('conversations').select('*').eq(col, payload.item_id).maybeSingle();
    if (existing) return existing as unknown as Conversation;
    const { data: created, error } = await sb
      .from('conversations')
      .insert({
        item_type: payload.item_type,
        [col]: payload.item_id,
        participant_one_id: item.reporter_id,
        participant_two_id: otherId === item.reporter_id ? userData.user.id : otherId,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return created as unknown as Conversation;
  },

  async getConversationMessages(conversationId: string): Promise<{ conversation: Conversation; messages: ChatMessage[] }> {
    const sb = requireClient();
    const [{ data: conv, error: cErr }, { data: messages, error: mErr }] = await Promise.all([
      sb.from('conversations').select('*').eq('id', conversationId).single(),
      sb.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: true }),
    ]);
    if (cErr) throw new Error(cErr.message);
    if (mErr) throw new Error(mErr.message);
    return { conversation: conv as unknown as Conversation, messages: (messages ?? []) as ChatMessage[] };
  },

  async sendMessage(conversationId: string, payload: { body: string; message_type?: 'text' | 'collection_details'; metadata?: unknown }): Promise<ChatMessage> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const { data, error } = await sb
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: userData.user.id,
        body: payload.body,
        message_type: payload.message_type ?? 'text',
        metadata: payload.metadata ?? null,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as ChatMessage;
  },

  async submitModerationReport(payload: { target_type: ReportTargetType; target_id: string; reason: ReportReason; details: string }): Promise<{ message: string }> {
    const sb = requireClient();
    const { data: userData } = await sb.auth.getUser();
    if (!userData.user) throw new Error('Authentication required.');
    const { error } = await sb.from('reports').insert({ ...payload, reporter_id: userData.user.id });
    if (error) throw new Error(error.message);
    return { message: 'Your safety report has been submitted for moderator review.' };
  },

  async getAdminUsers(): Promise<UserProfile[]> {
    const sb = requireClient();
    const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as UserProfile[];
  },

  async getAdminReports(): Promise<ModerationReport[]> {
    const sb = requireClient();
    const { data, error } = await sb.from('reports').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as ModerationReport[];
  },

  async getAdminAnalytics(): Promise<AdminAnalytics> {
    const summary = await this.getDashboardSummary();
    return {
      ...summary,
      total_users: 0,
      verified_users: 0,
      suspended_users: 0,
      open_moderation_reports: 0,
      pending_claims: 0,
      by_category: [],
      by_location: [],
    };
  },

  subscribeRealtime(
    userId: string,
    handlers: {
      onNotification?: (notification: NotificationItem) => void;
      onMessage?: (message: ChatMessage) => void;
      onClaimUpdate?: (claim: ItemClaim) => void;
    }
  ): () => void {
    const sb = requireClient();
    const channel = sb
      .channel(`campus-lf-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => handlers.onNotification?.(payload.new as NotificationItem)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => handlers.onMessage?.(payload.new as ChatMessage)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'item_claims' },
        (payload) => handlers.onClaimUpdate?.(payload.new as ItemClaim)
      )
      .subscribe();

    return () => {
      void sb.removeChannel(channel);
    };
  },
};
