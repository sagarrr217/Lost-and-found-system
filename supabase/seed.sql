-- Campus Lost & Found — Default Categories, Campus Locations & Sample Announcement Seed

insert into public.categories (name, slug, icon, is_sensitive, sort_order)
values
  ('Electronics', 'electronics', 'Laptop', true, 1),
  ('Wallets & Money', 'wallets-money', 'Wallet', true, 2),
  ('ID Cards', 'id-cards', 'IdCard', true, 3),
  ('Keys', 'keys', 'KeyRound', true, 4),
  ('Books & Notes', 'books-notes', 'BookOpen', false, 5),
  ('Bags', 'bags', 'Backpack', false, 6),
  ('Clothing', 'clothing', 'Shirt', false, 7),
  ('Accessories', 'accessories', 'Watch', false, 8),
  ('Other', 'other', 'Package', false, 9)
on conflict (slug) do nothing;

insert into public.campus_locations (name, building_code, zone)
values
  ('Main Library', 'LIB', 'Academic'),
  ('Central Canteen', 'CAN', 'Dining'),
  ('Lab 3 (Science Wing)', 'LAB-3', 'Academic'),
  ('North Parking Area', 'PRK-N', 'Transit'),
  ('Academic Block A — Classrooms', 'BLK-A', 'Academic'),
  ('University Playground & Track', 'FLD', 'Recreation'),
  ('Student Union Center', 'SUC', 'Community'),
  ('Admin & Security Desk', 'SEC', 'Administration'),
  ('Engineering Annex', 'ENG', 'Academic'),
  ('Hostel Courtyard', 'HST', 'Residential')
on conflict (name) do nothing;
