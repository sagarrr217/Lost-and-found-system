import { z } from 'zod';

export const signupSchema = z.object({
  email: z.email('Please enter a valid email address').transform((s) => s.trim().toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password is too long'),
  full_name: z.string().trim().min(2, 'Full name is required').max(100),
  department: z.string().trim().min(2, 'Department is required').max(100),
  year_or_role: z.string().trim().min(2, 'Year or role is required').max(100),
  role: z.enum(['student', 'faculty', 'staff']).default('student'),
});

export const loginSchema = z.object({
  email: z.email('Please enter a valid email address').transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.email('Please enter a valid email address').transform((s) => s.trim().toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, 'Reset token is invalid'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(100),
  department: z.string().trim().min(2).max(100),
  year_or_role: z.string().trim().min(2).max(100),
  avatar_url: z.string().max(500).nullable().optional(),
});

export const foundItemSchema = z.object({
  title: z.string().trim().min(3, 'Item title must be at least 3 characters').max(140),
  category_id: z.string().min(1, 'Please select a category'),
  description: z.string().trim().min(10, 'Please describe the found item (at least 10 characters)').max(2000),
  private_verification_details: z.string().trim().max(1000).nullable().optional(),
  found_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please enter a valid date'),
  found_location_id: z.string().min(1, 'Please select where the item was found'),
  found_location_detail: z.string().trim().max(200).optional().default(''),
  current_keeping_location: z.string().trim().min(3, 'Please specify where the item is currently kept').max(200),
  collection_instructions: z.string().trim().min(5, 'Please provide collection instructions').max(1000),
  collection_availability: z.string().trim().max(200).nullable().optional(),
  contact_preference: z.enum(['in_app_chat', 'campus_desk', 'both']).default('both'),
  photo_urls: z.array(z.string().min(1)).min(1, 'Please upload at least one photo of the found item').max(5),
});

export const foundItemUpdateSchema = foundItemSchema.partial().extend({
  status: z.enum(['available', 'claim_pending', 'returned', 'archived']).optional(),
  returned_to_user_id: z.string().nullable().optional(),
  returned_note: z.string().trim().max(500).nullable().optional(),
});

export const lostItemSchema = z.object({
  title: z.string().trim().min(3, 'Item name must be at least 3 characters').max(140),
  category_id: z.string().min(1, 'Please select a category'),
  description: z.string().trim().min(10, 'Please enter a description (at least 10 characters)').max(2000),
  distinguishing_features: z.string().trim().min(5, 'Please share distinguishing features').max(1000),
  lost_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please enter a valid approximate date'),
  lost_location_id: z.string().min(1, 'Please select the last known location'),
  lost_location_detail: z.string().trim().max(200).optional().default(''),
  reward_info: z.string().trim().max(300).nullable().optional(),
  photo_urls: z.array(z.string().min(1)).max(5).optional().default([]),
});

export const lostItemUpdateSchema = lostItemSchema.partial().extend({
  status: z.enum(['available', 'claim_pending', 'returned', 'archived']).optional(),
});

export const claimCreateSchema = z.object({
  found_item_id: z.string().min(1),
  proof_details: z.string().trim().min(8, 'Please provide identifying details to verify ownership').max(1500),
  claimant_note: z.string().trim().max(600).nullable().optional(),
});

export const claimActionSchema = z.object({
  action: z.enum(['approve', 'reject', 'request_info', 'answer_question', 'withdraw']),
  verification_question: z.string().trim().max(500).optional(),
  verification_answer: z.string().trim().max(1000).optional(),
  reviewer_note: z.string().trim().max(500).optional(),
});

export const messageCreateSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(2000),
  message_type: z.enum(['text', 'collection_details']).optional().default('text'),
  metadata: z
    .object({
      keeping_location: z.string().max(200).optional(),
      availability: z.string().max(200).optional(),
      instructions: z.string().max(1000).optional(),
    })
    .nullable()
    .optional(),
});

export const moderationReportSchema = z.object({
  target_type: z.enum(['found_item', 'lost_item', 'conversation', 'user']),
  target_id: z.string().min(1),
  reason: z.enum(['spam', 'fraudulent', 'harassment', 'inappropriate_content', 'unsafe_exchange', 'other']),
  details: z.string().trim().min(5, 'Please provide brief details about this report').max(1500),
});

export const notificationPrefsSchema = z.object({
  found_item_alerts: z.boolean(),
  message_alerts: z.boolean(),
  claim_alerts: z.boolean(),
  status_alerts: z.boolean(),
  watched_category_ids: z.array(z.string()).max(20),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  icon: z.string().trim().min(1).max(40).default('Package'),
  is_sensitive: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export const locationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  building_code: z.string().trim().min(1).max(16),
  zone: z.string().trim().min(2).max(40),
  is_active: z.boolean().default(true),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(5).max(1500),
  severity: z.enum(['info', 'warning', 'success']).default('info'),
  is_active: z.boolean().default(true),
});
