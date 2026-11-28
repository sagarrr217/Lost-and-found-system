import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createCampusApp, type AppInstance } from '../server/app.js';

class CookieSession {
  private cookies = new Map<string, string>();
  constructor(private baseUrl: string) {}

  get cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async req(urlPath: string, init?: RequestInit) {
    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(this.cookieHeader ? { Cookie: this.cookieHeader } : {}),
        ...(init?.headers ?? {}),
      },
    });
    const setCookies = res.headers.getSetCookie?.() || [];
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const eq = pair.indexOf('=');
      if (eq !== -1) {
        const name = pair.slice(0, eq).trim();
        const val = pair.slice(eq + 1).trim();
        if (!val || sc.includes('Max-Age=0') || sc.includes('Expires=Thu, 01 Jan 1970')) {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, val);
        }
      }
    }
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json };
  }
}

describe('Campus Lost & Found Full-Stack API & Realtime Integration', () => {
  let instance: AppInstance;
  let baseUrl: string;
  let wsBaseUrl: string;
  let tmpDir: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-lf-test-'));
    instance = createCampusApp({
      dbPath: path.join(tmpDir, 'test.db'),
      uploadsDir: path.join(tmpDir, 'uploads'),
    });
    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
  });

  afterAll(async () => {
    await instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('registers campus user with verified badge, enforces RBAC, and supports password reset', async () => {
    const alice = new CookieSession(baseUrl);
    const signup = await alice.req('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        email: 'alice.student@crestview.edu',
        password: 'Password123!',
        full_name: 'Alice Student',
        department: 'Physics',
        year_or_role: 'Year 2',
        role: 'student',
      }),
    });
    expect(signup.status).toBe(201);
    expect(signup.data.user.is_verified).toBe(true);
    expect(signup.data.college_domain_verified).toBe(true);

    // Regular student cannot access admin endpoints
    const forbidden = await alice.req('/api/admin/analytics');
    expect(forbidden.status).toBe(403);

    // Forgot & reset password flow
    const forgot = await alice.req('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice.student@crestview.edu' }),
    });
    expect(forgot.status).toBe(200);
    expect(forgot.data.preview_reset_token).toBeTruthy();

    const reset = await alice.req('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        token: forgot.data.preview_reset_token,
        password: 'NewPassword456!',
      }),
    });
    expect(reset.status).toBe(200);

    await alice.req('/api/auth/logout', { method: 'POST' });
    const badLogin = await alice.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice.student@crestview.edu', password: 'Password123!' }),
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await alice.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice.student@crestview.edu', password: 'NewPassword456!' }),
    });
    expect(goodLogin.status).toBe(200);
  });

  it('publishes found item, masks sensitive details publicly, notifies users in real time & offline', async () => {
    const finder = new CookieSession(baseUrl);
    const owner = new CookieSession(baseUrl);

    await finder.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'maya.patel@crestview.edu', password: 'CampusPass!2026' }),
    });
    await owner.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'liam.chen@crestview.edu', password: 'CampusPass!2026' }),
    });

    // Connect WebSocket for owner to verify real-time push
    const wsEvents: Array<{ type: string; payload: any }> = [];
    const ws = new WebSocket(wsBaseUrl, { headers: { Cookie: owner.cookieHeader } });
    await new Promise<void>((resolve) => ws.on('open', () => resolve()));
    ws.on('message', (raw) => {
      wsEvents.push(JSON.parse(raw.toString()));
    });

    const createFound = await finder.req('/api/found-items', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Navy Campus Wallet with Transit Pass',
        category_id: 'cat-wallets',
        description: 'Found near library entrance turnstiles.',
        private_verification_details: 'Contains ID ending 9910 and a gold gym locker key.',
        found_date: '2026-11-28',
        found_location_id: 'loc-library',
        found_location_detail: 'Main Turnstile',
        current_keeping_location: 'Main Library Front Desk',
        collection_instructions: 'Submit private claim with ID digits.',
        collection_availability: '9 AM - 6 PM',
        contact_preference: 'both',
        photo_urls: ['/sample-items/wallet.svg'],
      }),
    });
    expect(createFound.status).toBe(201);
    const foundId = createFound.data.item.id;
    expect(createFound.data.item.private_verification_details).toBe(
      'Contains ID ending 9910 and a gold gym locker key.'
    );

    // Wait briefly for WebSocket delivery
    await new Promise((r) => setTimeout(r, 100));
    const wsFoundNotif = wsEvents.find((e) => e.type === 'notification:new' && e.payload.item_id === foundId);
    expect(wsFoundNotif).toBeTruthy();
    expect(wsFoundNotif?.payload.action_url).toBe(`/found/${foundId}`);

    // Public/other user MUST NOT see private_verification_details
    const ownerView = await owner.req(`/api/found-items/${foundId}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.data.item.private_verification_details).toBeNull();
    expect(ownerView.data.item.has_private_verification).toBe(true);

    // Persisted notification check
    const notifs = await owner.req('/api/notifications');
    expect(notifs.status).toBe(200);
    expect(notifs.data.notifications.some((n: any) => n.item_id === foundId)).toBe(true);

    ws.close();

    // Claim + Verification Q&A + Approval + Chat + Block + Mark Returned
    const claimRes = await owner.req('/api/claims', {
      method: 'POST',
      body: JSON.stringify({
        found_item_id: foundId,
        proof_details: 'My ID ends in 9910 and there is a gold locker key inside.',
      }),
    });
    expect(claimRes.status).toBe(201);
    const claimId = claimRes.data.claim.id;

    // Finder asks question
    const askRes = await finder.req(`/api/claims/${claimId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'request_info',
        verification_question: 'What color is the transit card sleeve?',
      }),
    });
    expect(askRes.status).toBe(200);
    expect(askRes.data.claim.status).toBe('needs_info');

    // Owner answers question
    const ansRes = await owner.req(`/api/claims/${claimId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        action: 'answer_question',
        verification_answer: 'Clear sleeve with Crestview crest.',
      }),
    });
    expect(ansRes.status).toBe(200);
    expect(ansRes.data.claim.status).toBe('pending');

    // Finder approves claim (auto-creates chat)
    const approveRes = await finder.req(`/api/claims/${claimId}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'approve' }),
    });
    expect(approveRes.status).toBe(200);
    expect(approveRes.data.claim.status).toBe('approved');
    const convId = approveRes.data.claim.conversation_id;
    expect(convId).toBeTruthy();

    // Unauthorized 3rd user cannot read or post in private chat
    const outsider = new CookieSession(baseUrl);
    await outsider.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'elena.ross@crestview.edu', password: 'CampusPass!2026' }),
    });
    const outsiderRead = await outsider.req(`/api/conversations/${convId}/messages`);
    expect(outsiderRead.status).toBe(403);

    // Owner sends message and blocks finder afterwards
    const msgRes = await owner.req(`/api/conversations/${convId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: 'Heading to the Library desk now!' }),
    });
    expect(msgRes.status).toBe(201);

    // Mark item returned
    const returnRes = await finder.req(`/api/found-items/${foundId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'returned', returned_note: 'Collected at library desk.' }),
    });
    expect(returnRes.status).toBe(200);
    expect(returnRes.data.item.status).toBe('returned');

    // Active feed excludes returned item
    const activeFeed = await owner.req('/api/found-items?status=active');
    expect(activeFeed.data.items.some((i: any) => i.id === foundId)).toBe(false);
  });

  it('supports lost items reporting, safety reports, and admin moderation/analytics', async () => {
    const student = new CookieSession(baseUrl);
    await student.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'liam.chen@crestview.edu', password: 'CampusPass!2026' }),
    });

    const lostCreate = await student.req('/api/lost-items', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Graphing Calculator TI-84 Plus',
        category_id: 'cat-electronics',
        description: 'Lost in Lab 3 after circuits quiz.',
        distinguishing_features: 'Yellow sticker on battery cover.',
        lost_date: '2026-11-28',
        lost_location_id: 'loc-lab3',
      }),
    });
    expect(lostCreate.status).toBe(201);
    const lostId = lostCreate.data.item.id;

    // Submit safety report
    const rep = await student.req('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        target_type: 'lost_item',
        target_id: lostId,
        reason: 'other',
        details: 'Testing moderation queue workflow.',
      }),
    });
    expect(rep.status).toBe(201);

    // Admin reviews analytics & resolves moderation report
    const admin = new CookieSession(baseUrl);
    await admin.req('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'security.desk@crestview.edu', password: 'CampusPass!2026' }),
    });

    const analytics = await admin.req('/api/admin/analytics');
    expect(analytics.status).toBe(200);
    expect(analytics.data.total_reported).toBeGreaterThan(0);

    const modQueue = await admin.req('/api/admin/reports');
    expect(modQueue.status).toBe(200);
    expect(modQueue.data.reports.length).toBeGreaterThan(0);

    // Admin adds a new campus location
    const addLoc = await admin.req('/api/admin/locations', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Campus Observatory',
        building_code: 'OBS',
        zone: 'Academic',
        is_active: true,
      }),
    });
    expect(addLoc.status).toBe(201);
  });
});
