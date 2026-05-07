-- ─────────────────────────────────────────────────────────────────────────────
-- Synapse Database Schema
-- Run: npm run db:migrate
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS staff (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('housekeeping','maintenance','front_desk','security','manager')),
  pin         TEXT,
  active      BOOLEAN DEFAULT true,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rooms (
  id                 SERIAL PRIMARY KEY,
  room_number        TEXT NOT NULL UNIQUE,
  floor              INTEGER,
  status             TEXT NOT NULL DEFAULT 'dirty'
                       CHECK (status IN ('clean','dirty','in_progress','inspecting','do_not_disturb','maintenance','checked_out')),
  cleanliness_score  INTEGER,
  last_analyzed_at   TIMESTAMPTZ,
  last_cleaned_by    INTEGER REFERENCES staff(id),
  notes              TEXT,
  updated_at         TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasks (
  id              SERIAL PRIMARY KEY,
  room_id         INTEGER REFERENCES rooms(id),
  room_number     TEXT,
  issue_type      TEXT NOT NULL,
  urgency         TEXT NOT NULL DEFAULT 'routine'
                    CHECK (urgency IN ('routine','priority','urgent')),
  status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','in_progress','done','cancelled')),
  summary         TEXT NOT NULL,
  details         TEXT,
  assign_to       TEXT NOT NULL CHECK (assign_to IN ('housekeeping','maintenance','front_desk','security')),
  assigned_staff  INTEGER REFERENCES staff(id),
  source          TEXT DEFAULT 'manual' CHECK (source IN ('vision','voice','manual')),
  ai_data         JSONB,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  resolved_at     TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS room_inspections (
  id                SERIAL PRIMARY KEY,
  room_id           INTEGER REFERENCES rooms(id),
  staff_id          INTEGER REFERENCES staff(id),
  cleanliness_score INTEGER,
  ready_for_guest   BOOLEAN,
  overall_condition TEXT,
  recommended_action TEXT,
  issues_found      JSONB,
  image_analyzed    BOOLEAN DEFAULT false,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ── Indexes for common queries ───────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_tasks_status    ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_urgency   ON tasks(urgency);
CREATE INDEX IF NOT EXISTS idx_tasks_assign_to ON tasks(assign_to);
CREATE INDEX IF NOT EXISTS idx_rooms_status    ON rooms(status);

-- ── Seed data: sample rooms + staff ─────────────────────────────────────────
INSERT INTO staff (name, role) VALUES
  ('Maria Santos',  'housekeeping'),
  ('James Patel',   'maintenance'),
  ('Ana Reyes',     'front_desk'),
  ('David Kim',     'manager'),
  ('Priya Nair',    'housekeeping')
ON CONFLICT DO NOTHING;

INSERT INTO rooms (room_number, floor, status) VALUES
  ('101', 1, 'dirty'), ('102', 1, 'clean'), ('103', 1, 'checked_out'),
  ('201', 2, 'dirty'), ('202', 2, 'in_progress'), ('203', 2, 'clean'),
  ('301', 3, 'maintenance'), ('302', 3, 'clean'), ('303', 3, 'dirty'),
  ('401', 4, 'checked_out'), ('402', 4, 'dirty'), ('403', 4, 'clean')
ON CONFLICT DO NOTHING;
