'use strict';

const { z } = require('zod');

const LOCALES = ['tr', 'en', 'de', 'fr', 'es', 'it', 'pt', 'ja', 'ko', 'zh', 'ru', 'hi'];
const METHODS = ['apple', 'google', 'email_password'];

// GET /me, PATCH /me, POST /me/sign-in-methods — mock: assets/mock/me.json, me_linked.json (is_guest ek alan)
const Profile = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  avatar_url: z.string().nullable(),
  avatar_thumb_url: z.string().nullable(),
  avatar_media_id: z.string().nullable(),
  plan: z.string(),
  token_balance: z.number().int(),
  chat_count: z.number().int(),
  image_count: z.number().int(),
  assistant_count: z.number().int(),
  sign_in_method: z.string(),
  linked_methods: z.array(z.string()),
  pending_email: z.string().nullable(),
  invite_url: z.string(),
  is_guest: z.boolean(),
});

const GetMeResponse = Profile;

const UpdateMeBody = z
  .object({
    name: z.string().trim().min(1).max(60),
    email: z.string().trim().email().max(255),
    avatar_media_id: z.string().uuid().nullable(),
    language: z.enum(/** @type {[string, ...string[]]} */ (LOCALES)),
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'En az bir alan gerekli' });

const UpdateMeResponse = Profile;

const CreateMeSignInMethodsBody = z
  .object({
    method: z.enum(/** @type {[string, ...string[]]} */ (METHODS)),
    email: z.string().trim().email().max(255).optional(),
  })
  .strict();

const CreateMeSignInMethodsResponse = Profile;

// GET /me/notification-preferences — mock: assets/mock/notification_preferences.json
const NotificationPreferences = z.object({
  enabled: z.boolean(),
  reply_ready: z.boolean(),
  image_done: z.boolean(),
  low_tokens: z.boolean(),
  news_campaigns: z.boolean(),
});
const ListMeNotificationPreferencesResponse = NotificationPreferences;

const UpdateMeNotificationPreferencesBody = z
  .object({
    enabled: z.boolean(),
    reply_ready: z.boolean(),
    image_done: z.boolean(),
    low_tokens: z.boolean(),
    news_campaigns: z.boolean(),
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'En az bir alan gerekli' });

const UpdateMeNotificationPreferencesResponse = NotificationPreferences;

const CreateMeInterestsBody = z
  .object({
    interests: z.array(z.string().regex(/^[a-z_]{2,32}$/)).max(12),
  })
  .strict();

module.exports = { LOCALES, GetMeResponse, UpdateMeBody, UpdateMeResponse, CreateMeSignInMethodsBody, CreateMeSignInMethodsResponse, ListMeNotificationPreferencesResponse, UpdateMeNotificationPreferencesBody, UpdateMeNotificationPreferencesResponse, CreateMeInterestsBody };
