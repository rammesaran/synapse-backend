// ─────────────────────────────────────────────────────────────────────────────
// Demo Seed Script
// Run: node src/db/seed-demo.js
//
// Populates the database with realistic data for the hackathon demo.
// Safe to re-run — uses TRUNCATE + re-insert.
// ─────────────────────────────────────────────────────────────────────────────

import "dotenv/config";
import { pool } from "./index.js";

async function seed() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("TRUNCATE tasks, room_inspections, rooms, staff RESTART IDENTITY CASCADE");

    // ── Staff ────────────────────────────────────────────────────────────────
    await client.query(`
      INSERT INTO staff (name, role, pin, pin_salt) VALUES
      ('Maria Santos',   'housekeeping', 'e3b9c0b5a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8', 'demo_salt_1'),
      ('James Patel',    'maintenance',  'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2', 'demo_salt_2'),
      ('Ana Reyes',      'front_desk',   'b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3', 'demo_salt_3'),
      ('David Kim',      'manager',      'c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4', 'demo_salt_4'),
      ('Priya Nair',     'housekeeping', 'd4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5', 'demo_salt_5'),
      ('Ravi Menon',     'housekeeping', 'e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6', 'demo_salt_6'),
      ('Chen Wei',       'maintenance',  'f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7', 'demo_salt_7')
    `);

    // ── Rooms ────────────────────────────────────────────────────────────────
    await client.query(`
      INSERT INTO rooms (room_number, floor, status, cleanliness_score, notes) VALUES
      ('101', 1, 'clean',         9,  'VIP room, extra amenities requested'),
      ('102', 1, 'dirty',         3,  NULL),
      ('103', 1, 'checked_out',   NULL, 'Late checkout 2pm'),
      ('104', 1, 'in_progress',   NULL, NULL),
      ('105', 1, 'clean',         8,  NULL),
      ('201', 2, 'dirty',         2,  'Deep clean needed'),
      ('202', 2, 'clean',         10, NULL),
      ('203', 2, 'in_progress',   NULL, NULL),
      ('204', 2, 'checked_out',   NULL, NULL),
      ('205', 2, 'maintenance',   NULL, 'AC unit being replaced'),
      ('301', 3, 'clean',         9,  NULL),
      ('302', 3, 'dirty',         4,  NULL),
      ('303', 3, 'checked_out',   NULL, NULL),
      ('304', 3, 'clean',         7,  NULL),
      ('305', 3, 'do_not_disturb',NULL, 'Guest requested no service'),
      ('401', 4, 'clean',         8,  'Premium suite'),
      ('402', 4, 'dirty',         5,  NULL),
      ('403', 4, 'checked_out',   NULL, NULL),
      ('404', 4, 'maintenance',   NULL, 'Shower valve replacement')
    `);

    // ── Realistic tasks ──────────────────────────────────────────────────────
    await client.query(`
      INSERT INTO tasks (room_number, issue_type, urgency, status, summary, details, assign_to, source, created_at) VALUES
      ('201', 'safety',      'urgent',   'open',        'Broken glass on bathroom floor — do not enter', 'Guest reported cut foot. Glass from broken mirror.', 'maintenance', 'voice',  NOW() - INTERVAL '5 minutes'),
      ('102', 'cleanliness', 'priority', 'open',        'Full clean needed for checkout room 102',       'Bed sheets heavily soiled, food debris on carpet.',  'housekeeping','vision', NOW() - INTERVAL '12 minutes'),
      ('205', 'maintenance', 'priority', 'in_progress', 'AC unit replacement in progress — room 205',    'Technician on site. ETA 2 hours.',                   'maintenance', 'manual', NOW() - INTERVAL '45 minutes'),
      ('303', 'missing_item','routine',  'open',        'Towels and toiletries needed for room 303',      'Standard restocking after checkout.',                'housekeeping','voice',  NOW() - INTERVAL '8 minutes'),
      ('401', 'guest_request','priority','open',        'VIP guest in 401 requesting champagne and extra pillows', 'Guest arriving at 3pm. Anniversary stay.', 'front_desk',  'voice',  NOW() - INTERVAL '3 minutes'),
      ('404', 'maintenance', 'urgent',   'open',        'Shower valve leaking in room 404 — water on floor', 'Guest complained at front desk. Risk of slipping.','maintenance', 'vision', NOW() - INTERVAL '20 minutes'),
      ('302', 'stain',       'routine',  'open',        'Carpet stain near window in room 302',           'Brown stain approx 30cm. Needs spot cleaning.',      'housekeeping','vision', NOW() - INTERVAL '1 hour'),
      ('103', 'cleanliness', 'routine',  'done',        'Checkout clean completed for room 103',          NULL,                                                 'housekeeping','manual', NOW() - INTERVAL '2 hours')
    `);

    await client.query("COMMIT");
    console.log("✅  Demo data seeded successfully");
    console.log("    Staff PINs:");
    console.log("    (PINs are hashed with demo salts — use /api/auth/set-pin to set real PINs)");
    console.log("\n    Staff: Maria, James, Ana, David, Priya, Ravi, Chen");
    console.log("    Rooms: 19 rooms across 4 floors in various states");
    console.log("    Tasks: 8 tasks — urgent through routine, mix of sources\n");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", err.message);
    process.exit(1);
  } finally {
    client.release();
    pool.end();
  }
}

seed();
