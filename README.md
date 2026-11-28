# Campus Lost & Found Platform

A modern, responsive, full-stack web application designed for college campuses so students, faculty, and staff can report missing items, publish found belongings, receive real-time & offline-persisted alerts, verify ownership privately, chat securely, and moderate campus reports via a role-protected Admin Console.

## Key Capabilities

- **Authentication & Campus Verification**: Sign up, sign in, forgot/reset password, profile editing (photo, department, year/role), secure logout, and automatic **Verified Student/Staff** badges for college email domains (`.edu`, `.ac.in`, `.edu.in`, configurable via env).
- **Dashboard & Discovery**: Live summary metrics (total reported, available for collection, successfully returned, recent reports), instant keyword/reference-code search, 9 category filters, date range filters, campus location filters, and newest/oldest sorting.
- **Found & Lost Item Reporting**: Multi-photo upload (up to 5 photos), private hidden verification details on sensitive items (`Electronics`, `Wallets & Money`, `ID Cards`, `Keys`) hidden from public view, status lifecycle (`Available`, `Claim Pending`, `Returned`, `Archived`), edit/delete/mark-returned controls.
- **Real-Time & Offline-Persisted Notifications**: Publishing a Found Item creates persistent database notifications for all eligible registered users and pushes instant alerts over WebSocket (or Supabase Realtime). Includes unread count badge, quick popover dropdown, full notifications feed with item photo + `View Item` link, and per-user category/type notification preferences.
- **Ownership Claims & Verification**: Claimants submit private proof details; finders can ask follow-up verification questions, accept claims (auto-opening private chat), or decline.
- **Private Real-Time Chat**: Item-linked conversations without exposing phone numbers or email addresses, read indicators, structured Campus Collection Details cards, user blocking, and moderator abuse reporting.
- **Role-Based Admin Panel**: Protected `/admin` console for `admin` and `moderator` roles to view return analytics, moderate/remove listings, verify or suspend users, manage categories and campus locations, review reported chats/items, and publish campus-wide announcements.

---

## Architecture & Modes

The frontend talks through a unified provider layer (`src/services/api.ts`) supporting **two full-stack backends**:

1. **Built-in Local Full-Stack Mode (Zero external config required)**
   - **Express 5 + Node.js (`node:sqlite`) + `ws` WebSocket server + Multer local image storage** (`server/`).
   - Stores relational data in `server/data/campus_lf.db`, uploaded images in `server/uploads/`, authenticates via `scrypt` + HMAC-signed `HttpOnly` cookies, and pushes real-time chat & notifications over `/ws`.
   - Seeds realistic preview campus accounts and sample items on first run (all preview users share password `CampusPass!2026`).

2. **Production Supabase Mode**
   - Automatically activates when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set in `.env`.
   - Uses **Supabase Auth**, **PostgreSQL** with strict **Row Level Security (RLS)** on every table, a separate `found_item_secrets` table for sensitive verification clues, **PostgreSQL triggers** for server-side notification fan-out, **Supabase Storage** private buckets (`item-photos`, `avatars`), and **Supabase Realtime** (`postgres_changes`).

---

## Local Development Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Full-Stack Server & Vite Frontend
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API & WebSocket server: `http://localhost:3001` (proxied automatically by Vite on `/api`, `/uploads`, and `/ws`)

### 3. Run Typecheck, Tests & Production Build
```bash
npm run typecheck
npm test
npm run build
```

---

## Connecting Supabase for Production Deployment

1. Create a new project in [Supabase](https://supabase.com).
2. Run the SQL migrations in order inside the Supabase SQL Editor (or with `supabase db push`):
   - [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql)
   - [`supabase/migrations/002_rls_and_triggers.sql`](supabase/migrations/002_rls_and_triggers.sql)
   - [`supabase/seed.sql`](supabase/seed.sql) (seeds default categories and campus locations)
3. Copy `.env.example` to `.env` and fill in your Supabase credentials:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   VITE_CAMPUS_NAME=Crestview University
   VITE_ALLOWED_CAMPUS_DOMAINS=edu,ac.in,edu.in,crestview.edu
   ```
4. To grant an account Admin access in Supabase, insert a row into `public.admin_roles` for their user UUID (`role = 'admin'`).
5. **Deploy**:
   - **Supabase-backed frontend**: Deploy to Vercel, Netlify, or Cloudflare Pages (`npm run build:client`, output `dist/`), adding `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in hosting environment variables.
   - **Full-stack Node + SQLite server**: Deploy to Railway, Render, or Fly.io with persistent disk mounted at `server/data` and `server/uploads`, setting `SESSION_SECRET` and running `npm run build && npm start`.
