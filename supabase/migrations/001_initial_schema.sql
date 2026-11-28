-- Campus Lost & Found — Initial PostgreSQL / Supabase Schema
-- Follows Supabase security best practices:
--   - Explicit foreign key ON DELETE behaviors
--   - Indexed columns for RLS and query performance
--   - Separate protected table `found_item_secrets` for sensitive item details

create extension if not exists pgcrypto;

-- 1. Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  avatar_url text,
  department text not null default 'General Studies',
  year_or_role text not null default 'Student',
  role text not null default 'student' check (role in ('student', 'faculty', 'staff', 'moderator', 'admin')),
  is_verified boolean not null default false,
  is_suspended boolean not null default false,
  suspension_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles(email);
create index if not exists idx_profiles_role on public.profiles(role);

-- 2. Admin Roles (dedicated RBAC table)
create table if not exists public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin', 'moderator')),
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_roles_user_id on public.admin_roles(user_id);

-- 3. Categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  icon text not null default 'Package',
  is_sensitive boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Campus Locations
create table if not exists public.campus_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  building_code text not null,
  zone text not null default 'Academic',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. Found Items
create table if not exists public.found_items (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  description text not null,
  found_date date not null,
  found_location_id uuid not null references public.campus_locations(id) on delete restrict,
  found_location_detail text not null default '',
  current_keeping_location text not null,
  collection_instructions text not null,
  collection_availability text,
  contact_preference text not null default 'both' check (contact_preference in ('in_app_chat', 'campus_desk', 'both')),
  photo_urls jsonb not null default '[]'::jsonb,
  status text not null default 'available' check (status in ('available', 'claim_pending', 'returned', 'archived')),
  returned_to_user_id uuid references public.profiles(id) on delete set null,
  returned_at timestamptz,
  returned_note text,
  is_flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_found_items_reporter on public.found_items(reporter_id);
create index if not exists idx_found_items_category on public.found_items(category_id);
create index if not exists idx_found_items_location on public.found_items(found_location_id);
create index if not exists idx_found_items_status_created on public.found_items(status, created_at desc);

-- 5b. Protected Verification Secrets for Sensitive Found Items
create table if not exists public.found_item_secrets (
  found_item_id uuid primary key references public.found_items(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  private_verification_details text not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_found_item_secrets_reporter on public.found_item_secrets(reporter_id);

-- 6. Lost Items
create table if not exists public.lost_items (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  description text not null,
  distinguishing_features text not null,
  lost_date date not null,
  lost_location_id uuid not null references public.campus_locations(id) on delete restrict,
  lost_location_detail text not null default '',
  reward_info text,
  photo_urls jsonb not null default '[]'::jsonb,
  status text not null default 'available' check (status in ('available', 'claim_pending', 'returned', 'archived')),
  recovered_at timestamptz,
  is_flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lost_items_reporter on public.lost_items(reporter_id);
create index if not exists idx_lost_items_category on public.lost_items(category_id);
create index if not exists idx_lost_items_location on public.lost_items(lost_location_id);
create index if not exists idx_lost_items_status_created on public.lost_items(status, created_at desc);

-- 7. Conversations (must precede item_claims for FK)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('found', 'lost')),
  found_item_id uuid references public.found_items(id) on delete cascade,
  lost_item_id uuid references public.lost_items(id) on delete cascade,
  participant_one_id uuid not null references public.profiles(id) on delete cascade,
  participant_two_id uuid not null references public.profiles(id) on delete cascade,
  blocked_by_user_id uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  constraint chk_conversation_item check (
    (item_type = 'found' and found_item_id is not null and lost_item_id is null) or
    (item_type = 'lost' and lost_item_id is not null and found_item_id is null)
  ),
  constraint chk_distinct_participants check (participant_one_id <> participant_two_id)
);

create unique index if not exists uq_conversation_found_pair
  on public.conversations(found_item_id, participant_one_id, participant_two_id)
  where found_item_id is not null;

create unique index if not exists uq_conversation_lost_pair
  on public.conversations(lost_item_id, participant_one_id, participant_two_id)
  where lost_item_id is not null;

create index if not exists idx_conversations_p1 on public.conversations(participant_one_id, last_message_at desc);
create index if not exists idx_conversations_p2 on public.conversations(participant_two_id, last_message_at desc);

-- 8. Item Claims
create table if not exists public.item_claims (
  id uuid primary key default gen_random_uuid(),
  found_item_id uuid not null references public.found_items(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  proof_details text not null,
  claimant_note text,
  verification_question text,
  verification_answer text,
  reviewer_note text,
  status text not null default 'pending' check (status in ('pending', 'needs_info', 'approved', 'rejected', 'withdrawn')),
  conversation_id uuid references public.conversations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_item_claims_found_item on public.item_claims(found_item_id);
create index if not exists idx_item_claims_claimant on public.item_claims(claimant_id);
create unique index if not exists uq_active_claim_per_user
  on public.item_claims(found_item_id, claimant_id)
  where status in ('pending', 'needs_info', 'approved');

-- 9. Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  message_type text not null default 'text' check (message_type in ('text', 'collection_details', 'system')),
  metadata jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created on public.messages(conversation_id, created_at asc);
create index if not exists idx_messages_sender on public.messages(sender_id);

-- 10. Notification Preferences
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  found_item_alerts boolean not null default true,
  message_alerts boolean not null default true,
  claim_alerts boolean not null default true,
  status_alerts boolean not null default true,
  watched_category_ids jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 11. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'new_found_item',
    'new_message',
    'claim_submitted',
    'claim_question',
    'claim_response',
    'claim_approved',
    'claim_rejected',
    'item_status_changed',
    'item_returned',
    'announcement'
  )),
  title text not null,
  message text not null,
  item_type text check (item_type in ('found', 'lost')),
  item_id uuid,
  item_title text,
  item_photo_url text,
  action_url text not null default '/notifications',
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, is_read, created_at desc);

-- 12. Moderation Reports (reported items, chats, or users)
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('found_item', 'lost_item', 'conversation', 'user')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'fraudulent', 'harassment', 'inappropriate_content', 'unsafe_exchange', 'other')),
  details text not null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note text,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_reports_status_created on public.reports(status, created_at desc);
create index if not exists idx_reports_reporter on public.reports(reporter_id);

-- 13. User Blocks
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint chk_no_self_block check (blocker_id <> blocked_id)
);

-- 14. Campus Announcements
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references public.profiles(id) on delete set null,
  title text not null,
  body text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'success')),
  is_active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_announcements_active on public.announcements(is_active, created_at desc);
