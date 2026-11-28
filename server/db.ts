import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ?? process.env.DB_PATH ?? path.resolve(process.cwd(), 'server', 'data', 'campus_lf.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      avatar_url TEXT,
      department TEXT NOT NULL DEFAULT 'General Studies',
      year_or_role TEXT NOT NULL DEFAULT 'Student',
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'faculty', 'staff', 'moderator', 'admin')),
      is_verified INTEGER NOT NULL DEFAULT 0,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      suspension_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

    CREATE TABLE IF NOT EXISTS admin_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('admin', 'moderator')),
      granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      icon TEXT NOT NULL DEFAULT 'Package',
      is_sensitive INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campus_locations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      building_code TEXT NOT NULL,
      zone TEXT NOT NULL DEFAULT 'Academic',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS found_items (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      description TEXT NOT NULL,
      private_verification_details TEXT,
      found_date TEXT NOT NULL,
      found_location_id TEXT NOT NULL REFERENCES campus_locations(id) ON DELETE RESTRICT,
      found_location_detail TEXT NOT NULL DEFAULT '',
      current_keeping_location TEXT NOT NULL,
      collection_instructions TEXT NOT NULL,
      collection_availability TEXT,
      contact_preference TEXT NOT NULL DEFAULT 'both' CHECK (contact_preference IN ('in_app_chat', 'campus_desk', 'both')),
      photo_urls TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'claim_pending', 'returned', 'archived')),
      returned_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      returned_at TEXT,
      returned_note TEXT,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_found_items_reporter ON found_items(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_found_items_category ON found_items(category_id);
    CREATE INDEX IF NOT EXISTS idx_found_items_location ON found_items(found_location_id);
    CREATE INDEX IF NOT EXISTS idx_found_items_status ON found_items(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS lost_items (
      id TEXT PRIMARY KEY,
      reference_code TEXT NOT NULL UNIQUE,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      description TEXT NOT NULL,
      distinguishing_features TEXT NOT NULL,
      lost_date TEXT NOT NULL,
      lost_location_id TEXT NOT NULL REFERENCES campus_locations(id) ON DELETE RESTRICT,
      lost_location_detail TEXT NOT NULL DEFAULT '',
      reward_info TEXT,
      photo_urls TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'claim_pending', 'returned', 'archived')),
      recovered_at TEXT,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_lost_items_reporter ON lost_items(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_lost_items_category ON lost_items(category_id);
    CREATE INDEX IF NOT EXISTS idx_lost_items_location ON lost_items(lost_location_id);
    CREATE INDEX IF NOT EXISTS idx_lost_items_status ON lost_items(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL CHECK (item_type IN ('found', 'lost')),
      found_item_id TEXT REFERENCES found_items(id) ON DELETE CASCADE,
      lost_item_id TEXT REFERENCES lost_items(id) ON DELETE CASCADE,
      participant_one_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      participant_two_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_message_preview TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS uq_conv_found
      ON conversations(found_item_id, participant_one_id, participant_two_id)
      WHERE found_item_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_conv_lost
      ON conversations(lost_item_id, participant_one_id, participant_two_id)
      WHERE lost_item_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS item_claims (
      id TEXT PRIMARY KEY,
      found_item_id TEXT NOT NULL REFERENCES found_items(id) ON DELETE CASCADE,
      claimant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      proof_details TEXT NOT NULL,
      claimant_note TEXT,
      verification_question TEXT,
      verification_answer TEXT,
      reviewer_note TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'needs_info', 'approved', 'rejected', 'withdrawn')),
      conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_claims_found_item ON item_claims(found_item_id);
    CREATE INDEX IF NOT EXISTS idx_claims_claimant ON item_claims(claimant_id);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'collection_details', 'system')),
      metadata TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      found_item_alerts INTEGER NOT NULL DEFAULT 1,
      message_alerts INTEGER NOT NULL DEFAULT 1,
      claim_alerts INTEGER NOT NULL DEFAULT 1,
      status_alerts INTEGER NOT NULL DEFAULT 1,
      watched_category_ids TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      item_type TEXT,
      item_id TEXT,
      item_title TEXT,
      item_photo_url TEXT,
      action_url TEXT NOT NULL DEFAULT '/notifications',
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL CHECK (target_type IN ('found_item', 'lost_item', 'conversation', 'user')),
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('spam', 'fraudulent', 'harassment', 'inappropriate_content', 'unsafe_exchange', 'other')),
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
      resolution_note TEXT,
      resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'success')),
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  if (process.env.SKIP_SEED !== 'true') {
    seedDatabaseIfEmpty(db);
  }

  return db;
}

function seedDatabaseIfEmpty(db: DatabaseSync): void {
  const existingCat = db.prepare('SELECT COUNT(*) as count FROM categories').get() as { count: number };
  if (existingCat.count > 0) return;

  const categories = [
    { id: 'cat-electronics', name: 'Electronics', slug: 'electronics', icon: 'Laptop', sensitive: 1, order: 1 },
    { id: 'cat-wallets', name: 'Wallets & Money', slug: 'wallets-money', icon: 'Wallet', sensitive: 1, order: 2 },
    { id: 'cat-idcards', name: 'ID Cards', slug: 'id-cards', icon: 'IdCard', sensitive: 1, order: 3 },
    { id: 'cat-keys', name: 'Keys', slug: 'keys', icon: 'KeyRound', sensitive: 1, order: 4 },
    { id: 'cat-books', name: 'Books & Notes', slug: 'books-notes', icon: 'BookOpen', sensitive: 0, order: 5 },
    { id: 'cat-bags', name: 'Bags', slug: 'bags', icon: 'Backpack', sensitive: 0, order: 6 },
    { id: 'cat-clothing', name: 'Clothing', slug: 'clothing', icon: 'Shirt', sensitive: 0, order: 7 },
    { id: 'cat-accessories', name: 'Accessories', slug: 'accessories', icon: 'Watch', sensitive: 0, order: 8 },
    { id: 'cat-other', name: 'Other', slug: 'other', icon: 'Package', sensitive: 0, order: 9 },
  ];

  const insertCat = db.prepare(
    'INSERT INTO categories (id, name, slug, icon, is_sensitive, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)'
  );
  for (const c of categories) {
    insertCat.run(c.id, c.name, c.slug, c.icon, c.sensitive, c.order);
  }

  const locations = [
    { id: 'loc-library', name: 'Main Library', code: 'LIB', zone: 'Academic' },
    { id: 'loc-canteen', name: 'Central Canteen', code: 'CAN', zone: 'Dining' },
    { id: 'loc-lab3', name: 'Lab 3 (Science Wing)', code: 'LAB-3', zone: 'Academic' },
    { id: 'loc-parking', name: 'North Parking Area', code: 'PRK-N', zone: 'Transit' },
    { id: 'loc-classroom', name: 'Academic Block A — Classrooms', code: 'BLK-A', zone: 'Academic' },
    { id: 'loc-playground', name: 'University Playground & Track', code: 'FLD', zone: 'Recreation' },
    { id: 'loc-union', name: 'Student Union Center', code: 'SUC', zone: 'Community' },
    { id: 'loc-security', name: 'Admin & Security Desk', code: 'SEC', zone: 'Administration' },
    { id: 'loc-eng', name: 'Engineering Annex', code: 'ENG', zone: 'Academic' },
    { id: 'loc-hostel', name: 'Hostel Courtyard', code: 'HST', zone: 'Residential' },
  ];

  const insertLoc = db.prepare(
    'INSERT INTO campus_locations (id, name, building_code, zone, is_active) VALUES (?, ?, ?, ?, 1)'
  );
  for (const l of locations) {
    insertLoc.run(l.id, l.name, l.code, l.zone);
  }

  // Preview mode users (all share password `CampusPass!2026` for development testing)
  const demoPass = hashPassword('CampusPass!2026');
  const users = [
    {
      id: 'usr-admin',
      email: 'security.desk@crestview.edu',
      name: 'Officer Marcus Vance',
      dept: 'Campus Safety & Security',
      yr: 'Head Security Officer',
      role: 'admin',
      verified: 1,
    },
    {
      id: 'usr-maya',
      email: 'maya.patel@crestview.edu',
      name: 'Maya Patel',
      dept: 'Computer Science',
      yr: 'B.S. Junior (Year 3)',
      role: 'student',
      verified: 1,
    },
    {
      id: 'usr-liam',
      email: 'liam.chen@crestview.edu',
      name: 'Liam Chen',
      dept: 'Electrical Engineering',
      yr: 'B.S. Sophomore (Year 2)',
      role: 'student',
      verified: 1,
    },
    {
      id: 'usr-elena',
      email: 'elena.ross@crestview.edu',
      name: 'Dr. Elena Ross',
      dept: 'Chemistry',
      yr: 'Associate Professor',
      role: 'faculty',
      verified: 1,
    },
    {
      id: 'usr-sam',
      email: 'sam.rivera@crestview.edu',
      name: 'Sam Rivera',
      dept: 'Student Affairs',
      yr: 'Campus Moderator',
      role: 'moderator',
      verified: 1,
    },
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password_hash, full_name, department, year_or_role, role, is_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPref = db.prepare(`INSERT INTO notification_preferences (user_id) VALUES (?)`);
  for (const u of users) {
    insertUser.run(u.id, u.email, demoPass, u.name, u.dept, u.yr, u.role, u.verified);
    insertPref.run(u.id);
  }

  db.prepare(`INSERT INTO admin_roles (id, user_id, role, granted_by) VALUES (?, ?, ?, ?)`).run(
    'ar-1',
    'usr-admin',
    'admin',
    'usr-admin'
  );
  db.prepare(`INSERT INTO admin_roles (id, user_id, role, granted_by) VALUES (?, ?, ?, ?)`).run(
    'ar-2',
    'usr-sam',
    'moderator',
    'usr-admin'
  );

  const now = Date.now();
  const isoAgo = (hoursAgo: number) => new Date(now - hoursAgo * 3600_000).toISOString();
  const dateAgo = (daysAgo: number) => new Date(now - daysAgo * 86400_000).toISOString().slice(0, 10);

  const insertFound = db.prepare(`
    INSERT INTO found_items (
      id, reference_code, reporter_id, title, category_id, description,
      private_verification_details, found_date, found_location_id, found_location_detail,
      current_keeping_location, collection_instructions, collection_availability,
      contact_preference, photo_urls, status, returned_at, returned_note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertFound.run(
    'fnd-101',
    'FND-1041',
    'usr-maya',
    'Silver Wireless Noise-Canceling Headphones',
    'cat-electronics',
    'Over-ear silver Bluetooth headphones found inside a dark hard-shell carrying case on a study carrel.',
    'Serial suffix ends in 884K; left earcup has a small university robotics sticker inside the pouch.',
    dateAgo(0),
    'loc-library',
    '2nd Floor Quiet Study Desk #14',
    'Main Library Front Reception Desk',
    'Please bring your student ID and verify the sticker or serial digits via Claim This Item before pickup.',
    'Mon–Sat, 8:30 AM – 8:00 PM',
    'both',
    JSON.stringify(['/sample-items/headphones.svg']),
    'available',
    null,
    null,
    isoAgo(3),
    isoAgo(3)
  );

  insertFound.run(
    'fnd-102',
    'FND-1042',
    'usr-elena',
    'Black Leather Bi-Fold Wallet',
    'cat-wallets',
    'Found near the coffee counter after the 11 AM lecture rush. Kept safe with intact contents.',
    'Contains Crestview transit pass ending 409, library card, and $25 cash in two bills.',
    dateAgo(1),
    'loc-canteen',
    'South Patio Bench near Espresso Bar',
    'Admin & Security Desk (Room 102)',
    'Submit a private claim describing the cards inside and pick up directly from Campus Security Desk.',
    'Daily, 8:00 AM – 6:00 PM',
    'campus_desk',
    JSON.stringify(['/sample-items/wallet.svg']),
    'claim_pending',
    null,
    null,
    isoAgo(18),
    isoAgo(10)
  );

  insertFound.run(
    'fnd-103',
    'FND-1043',
    'usr-liam',
    'Keychain with Brass Locker Key & Blue Lanyard',
    'cat-keys',
    'Set of 3 keys attached to a campus blue fabric lanyard and a small silver carabiner.',
    'Includes a Lab 3 locker tag stamped #B-19 and a small yellow bike lock key.',
    dateAgo(1),
    'loc-lab3',
    'Bench outside Electronics Bay 2',
    'With Finder — Engineering Annex Study Lounge',
    'Message me via in-app chat or verify the locker tag number to arrange handover at Student Union.',
    'Weekdays, 12:00 PM – 4:00 PM',
    'in_app_chat',
    JSON.stringify(['/sample-items/keys.svg']),
    'available',
    null,
    null,
    isoAgo(26),
    isoAgo(26)
  );

  insertFound.run(
    'fnd-104',
    'FND-1044',
    'usr-admin',
    'University Student ID Card (Protected Details)',
    'cat-idcards',
    'Found near the north bicycle racks. Full name and student ID number are masked for privacy.',
    'Issued to Jordan M., Department of Biology, ID ending 7721.',
    dateAgo(2),
    'loc-parking',
    'North Bicycle Rack Row C',
    'Admin & Security Desk (Room 102)',
    'Verify your full name, department, and last 4 digits of your ID number in a claim request.',
    'Mon–Sun, 7:00 AM – 9:00 PM',
    'campus_desk',
    JSON.stringify(['/sample-items/idcard.svg']),
    'available',
    null,
    null,
    isoAgo(44),
    isoAgo(44)
  );

  insertFound.run(
    'fnd-105',
    'FND-1045',
    'usr-sam',
    'Hardcover Linear Algebra Textbook & Spiral Notebook',
    'cat-books',
    'Gilbert Strang 5th Edition hardcover textbook with a navy spiral notebook tucked inside.',
    null,
    dateAgo(3),
    'loc-classroom',
    'Block A — Room 204 Front Row',
    'Student Union Info Counter',
    'Ask the Student Union desk attendant and check your handwritten name inside the cover.',
    'Mon–Fri, 9:00 AM – 5:00 PM',
    'both',
    JSON.stringify(['/sample-items/notebook.svg']),
    'returned',
    isoAgo(12),
    'Returned to verified student owner at Student Union counter.',
    isoAgo(70),
    isoAgo(12)
  );

  insertFound.run(
    'fnd-106',
    'FND-1046',
    'usr-maya',
    'Insulated Slate Blue Water Bottle & Canvas Tote',
    'cat-bags',
    'Canvas tote bag containing a matte slate insulated bottle and an umbrella.',
    null,
    dateAgo(4),
    'loc-playground',
    'Bleachers near Track Lane 1',
    'University Sports Complex Reception',
    'Collect from the equipment checkout counter at the track.',
    'Daily, 7:00 AM – 7:00 PM',
    'both',
    JSON.stringify(['/sample-items/backpack.svg']),
    'returned',
    isoAgo(24),
    'Owner picked up from Sports Complex.',
    isoAgo(92),
    isoAgo(24)
  );

  const insertLost = db.prepare(`
    INSERT INTO lost_items (
      id, reference_code, reporter_id, title, category_id, description,
      distinguishing_features, lost_date, lost_location_id, lost_location_detail,
      reward_info, photo_urls, status, recovered_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertLost.run(
    'lst-201',
    'LST-2011',
    'usr-liam',
    'Space Gray 14-inch Laptop Charger & USB-C Hub',
    'cat-electronics',
    'Left my 67W USB-C power brick and aluminum multiport adapter plugged into the wall outlet after lab.',
    'White braided cable has a green zip-tie near the MagSafe/USB-C tip and initials L.C. in silver sharpie.',
    dateAgo(0),
    'loc-eng',
    'Engineering Annex Room 302 Power Strip',
    'Coffee treat at Central Canteen (campus pickup only)',
    JSON.stringify(['/sample-items/charger.svg']),
    'available',
    null,
    isoAgo(5),
    isoAgo(5)
  );

  insertLost.run(
    'lst-202',
    'LST-2012',
    'usr-maya',
    'Olive Green Canvas Daypack (15" Sleeve)',
    'cat-bags',
    'Misplaced during afternoon break. Contains lab coat, scientific calculator, and pencil case.',
    'Has an embroidered mountain patch on the front pocket and a brass zipper pull missing on the side pocket.',
    dateAgo(1),
    'loc-canteen',
    'Indoor Seating Table near Window',
    null,
    JSON.stringify(['/sample-items/backpack.svg']),
    'available',
    null,
    isoAgo(20),
    isoAgo(20)
  );

  insertLost.run(
    'lst-203',
    'LST-2013',
    'usr-elena',
    'Tortoiseshell Prescription Reading Glasses',
    'cat-accessories',
    'Slipped out of coat pocket while walking from Lab 3 toward the main quad.',
    'Inside a charcoal felt fold-flat case stamped "OpticCare"; nose pad on left side is slightly scuffed.',
    dateAgo(2),
    'loc-lab3',
    'Walkway between Lab 3 and Library Steps',
    null,
    JSON.stringify(['/sample-items/glasses.svg']),
    'available',
    null,
    isoAgo(40),
    isoAgo(40)
  );

  insertLost.run(
    'lst-204',
    'LST-2014',
    'usr-sam',
    'Navy Varsity Zip-Up Hoodie (Size M)',
    'cat-clothing',
    'Left draped on the bench after intramural soccer practice.',
    'Small white thread repair near the left cuff and Crestview Athletics embroidery on chest.',
    dateAgo(5),
    'loc-playground',
    'East Bleachers',
    null,
    JSON.stringify(['/sample-items/hoodie.svg']),
    'returned',
    isoAgo(30),
    isoAgo(110),
    isoAgo(30)
  );

  // Sample claim on fnd-102 (Black Leather Bi-Fold Wallet)
  db.prepare(`
    INSERT INTO item_claims (
      id, found_item_id, claimant_id, proof_details, claimant_note, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'clm-301',
    'fnd-102',
    'usr-liam',
    'My transit pass ends in 409 and there should be two bills plus a student library card inside.',
    'I dropped it right after ordering espresso around 11:15 AM.',
    'pending',
    isoAgo(10),
    isoAgo(10)
  );

  // Sample conversation + messages between Maya & Liam on fnd-101
  db.prepare(`
    INSERT INTO conversations (
      id, item_type, found_item_id, lost_item_id, participant_one_id, participant_two_id,
      last_message_at, last_message_preview, created_at
    ) VALUES (?, 'found', ?, NULL, ?, ?, ?, ?, ?)
  `).run(
    'conv-401',
    'fnd-101',
    'usr-maya',
    'usr-liam',
    isoAgo(2),
    'Thanks! I dropped them off at the Library Reception Desk — bring your ID!',
    isoAgo(2.5)
  );

  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, body, message_type, is_read, created_at)
    VALUES (?, ?, ?, ?, 'text', 1, ?)
  `).run(
    'msg-501',
    'conv-401',
    'usr-liam',
    'Hi Maya! I think those silver headphones on the 2nd floor might belong to my lab partner. Are they still at the library?',
    isoAgo(2.5)
  );

  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender_id, body, message_type, is_read, created_at)
    VALUES (?, ?, ?, ?, 'text', 0, ?)
  `).run(
    'msg-502',
    'conv-401',
    'usr-maya',
    'Thanks! I dropped them off at the Library Reception Desk — bring your ID!',
    isoAgo(2)
  );

  // Sample persistent notifications for users
  const insertNotif = db.prepare(`
    INSERT INTO notifications (
      id, user_id, type, title, message, item_type, item_id, item_title, item_photo_url, action_url, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const uid of ['usr-liam', 'usr-elena', 'usr-admin', 'usr-sam']) {
    insertNotif.run(
      `ntf-fnd101-${uid}`,
      uid,
      'new_found_item',
      'Found item reported: Silver Wireless Noise-Canceling Headphones',
      'Found near Main Library — Over-ear silver Bluetooth headphones found inside a dark hard-shell carrying case.',
      'found',
      'fnd-101',
      'Silver Wireless Noise-Canceling Headphones',
      '/sample-items/headphones.svg',
      '/found/fnd-101',
      0,
      isoAgo(3)
    );
  }

  insertNotif.run(
    'ntf-msg-liam',
    'usr-liam',
    'new_message',
    'New message from Maya Patel',
    'Thanks! I dropped them off at the Library Reception Desk — bring your ID!',
    'found',
    'fnd-101',
    'Silver Wireless Noise-Canceling Headphones',
    '/sample-items/headphones.svg',
    '/messages/conv-401',
    0,
    isoAgo(2)
  );

  insertNotif.run(
    'ntf-clm-elena',
    'usr-elena',
    'claim_submitted',
    'New claim request for Black Leather Bi-Fold Wallet',
    'Liam Chen submitted ownership verification details for review.',
    'found',
    'fnd-102',
    'Black Leather Bi-Fold Wallet',
    '/sample-items/wallet.svg',
    '/found/fnd-102',
    0,
    isoAgo(10)
  );

  // Sample active campus announcement
  db.prepare(`
    INSERT INTO announcements (id, author_id, title, body, severity, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(
    'ann-1',
    'usr-admin',
    'Safe Campus Handover Policy',
    'Always arrange lost & found exchanges at public campus desks (Admin Security Desk Room 102, Main Library Reception, or Student Union Counter). Never share personal phone numbers or meet off-campus.',
    'info',
    isoAgo(48)
  );
}
