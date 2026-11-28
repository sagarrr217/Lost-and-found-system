export type UserRole = 'student' | 'faculty' | 'staff' | 'moderator' | 'admin';

export type ItemStatus = 'available' | 'claim_pending' | 'returned' | 'archived';

export type ContactPreference = 'in_app_chat' | 'campus_desk' | 'both';

export type ClaimStatus = 'pending' | 'needs_info' | 'approved' | 'rejected' | 'withdrawn';

export type NotificationType =
  | 'new_found_item'
  | 'new_message'
  | 'claim_submitted'
  | 'claim_question'
  | 'claim_response'
  | 'claim_approved'
  | 'claim_rejected'
  | 'item_status_changed'
  | 'item_returned'
  | 'announcement';

export type ReportTargetType = 'found_item' | 'lost_item' | 'conversation' | 'user';
export type ReportReason =
  | 'spam'
  | 'fraudulent'
  | 'harassment'
  | 'inappropriate_content'
  | 'unsafe_exchange'
  | 'other';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface PublicProfile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  department: string;
  year_or_role: string;
  role: UserRole;
  is_verified: boolean;
  is_suspended?: boolean;
  created_at?: string;
}

export interface UserProfile extends PublicProfile {
  email: string;
  is_suspended: boolean;
  suspension_reason: string | null;
  admin_role?: 'admin' | 'moderator' | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  is_sensitive: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface CampusLocation {
  id: string;
  name: string;
  building_code: string;
  zone: string;
  is_active: boolean;
}

export interface FoundItem {
  id: string;
  reference_code: string;
  reporter_id: string;
  reporter: PublicProfile;
  title: string;
  category_id: string;
  category: Category;
  description: string;
  /** Visible ONLY to the reporter and admins; masked/omitted for public viewers */
  private_verification_details?: string | null;
  has_private_verification: boolean;
  found_date: string;
  found_location_id: string;
  found_location: CampusLocation;
  found_location_detail: string;
  current_keeping_location: string;
  collection_instructions: string;
  collection_availability: string | null;
  contact_preference: ContactPreference;
  photo_urls: string[];
  status: ItemStatus;
  returned_to_user_id: string | null;
  returned_at: string | null;
  returned_note: string | null;
  is_flagged: boolean;
  active_claims_count?: number;
  created_at: string;
  updated_at: string;
}

export interface LostItem {
  id: string;
  reference_code: string;
  reporter_id: string;
  reporter: PublicProfile;
  title: string;
  category_id: string;
  category: Category;
  description: string;
  distinguishing_features: string;
  lost_date: string;
  lost_location_id: string;
  lost_location: CampusLocation;
  lost_location_detail: string;
  reward_info: string | null;
  photo_urls: string[];
  status: ItemStatus;
  recovered_at: string | null;
  is_flagged: boolean;
  created_at: string;
  updated_at: string;
}

export interface ItemClaim {
  id: string;
  found_item_id: string;
  found_item_title?: string;
  found_item_photo?: string | null;
  claimant_id: string;
  claimant: PublicProfile;
  proof_details: string;
  claimant_note: string | null;
  verification_question: string | null;
  verification_answer: string | null;
  reviewer_note: string | null;
  status: ClaimStatus;
  conversation_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  item_type: 'found' | 'lost';
  found_item_id: string | null;
  lost_item_id: string | null;
  item_summary: {
    id: string;
    title: string;
    reference_code: string;
    status: ItemStatus;
    photo_url: string | null;
    location_name: string;
    collection_location?: string;
  } | null;
  participant_one_id: string;
  participant_two_id: string;
  other_participant: PublicProfile;
  blocked_by_user_id: string | null;
  is_blocked_between_users: boolean;
  last_message_at: string;
  last_message_preview: string;
  unread_count: number;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  message_type: 'text' | 'collection_details' | 'system';
  metadata: {
    keeping_location?: string;
    availability?: string;
    instructions?: string;
  } | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  message: string;
  item_type: 'found' | 'lost' | null;
  item_id: string | null;
  item_title: string | null;
  item_photo_url: string | null;
  action_url: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  user_id: string;
  found_item_alerts: boolean;
  message_alerts: boolean;
  claim_alerts: boolean;
  status_alerts: boolean;
  watched_category_ids: string[];
  updated_at: string;
}

export interface ModerationReport {
  id: string;
  reporter_id: string;
  reporter?: PublicProfile;
  target_type: ReportTargetType;
  target_id: string;
  target_label?: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface Announcement {
  id: string;
  author_id: string | null;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'success';
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface DashboardSummary {
  total_reported: number;
  available_for_collection: number;
  successfully_returned: number;
  active_lost_count: number;
  active_found_count: number;
  recent_reports_7d: number;
  return_rate_percent: number;
}

export interface AdminAnalytics extends DashboardSummary {
  total_users: number;
  verified_users: number;
  suspended_users: number;
  open_moderation_reports: number;
  pending_claims: number;
  by_category: Array<{ category_name: string; lost_count: number; found_count: number; returned_count: number }>;
  by_location: Array<{ location_name: string; total_count: number }>;
}

export interface ItemFilters {
  search?: string;
  categoryId?: string;
  locationId?: string;
  status?: ItemStatus | 'active' | 'all';
  dateRange?: 'all' | 'today' | '7d' | '30d' | 'custom';
  dateFrom?: string;
  dateTo?: string;
  sort?: 'newest' | 'oldest';
}
