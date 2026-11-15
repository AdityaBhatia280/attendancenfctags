CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_code text UNIQUE NOT NULL,
 first_name text NOT NULL, last_name text NOT NULL, preferred_name text NOT NULL DEFAULT '',
 email text UNIQUE, kind text NOT NULL DEFAULT 'student' CHECK(kind IN ('student','mentor')),
 graduation_year integer, subteams text[] NOT NULL DEFAULT '{}', active boolean NOT NULL DEFAULT true,
 approval text NOT NULL DEFAULT 'approved' CHECK(approval IN ('pending','approved')),
 joined_at timestamptz NOT NULL DEFAULT now(), season text NOT NULL DEFAULT '2026–27',
 preferences jsonb NOT NULL DEFAULT '{}', version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid UNIQUE NOT NULL REFERENCES members(id),
 email text UNIQUE NOT NULL, password_hash text NOT NULL,
 role text NOT NULL DEFAULT 'member' CHECK(role IN ('member','staff','admin')),
 auth_version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS auth_sessions (sid varchar PRIMARY KEY, sess json NOT NULL, expire timestamp NOT NULL);
CREATE INDEX IF NOT EXISTS auth_sessions_expire ON auth_sessions(expire);
CREATE TABLE IF NOT EXISTS invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 token_hash text UNIQUE NOT NULL, purpose text NOT NULL DEFAULT 'invite' CHECK(purpose IN ('invite','recovery')),
 expires_at timestamptz NOT NULL, redeemed_at timestamptz, created_by uuid REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS settings (id integer PRIMARY KEY CHECK(id=1), value jsonb NOT NULL, version integer NOT NULL DEFAULT 1);
INSERT INTO settings(id,value) VALUES(1,'{"teamName":"Radicubs 7503","timezone":"America/Chicago","weekStart":1,"season":"2026–27","seasonStart":"2026-06-01","seasonEnd":"2027-06-01","subteams":["Mechanical","Programming","Electrical","Business","Design"],"reviewHours":12,"sessionDays":30,"allowUnscheduled":true,"roomCodeRequired":false,"displayNames":false,"memberLeaderboard":false,"retentionDays":1095,"lateMinutes":15,"notifications":true}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS meeting_series (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, timezone text NOT NULL,
 weekdays integer[] NOT NULL, local_start text NOT NULL, local_end text NOT NULL,
 until_date date NOT NULL, created_by uuid REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS meetings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), series_id uuid REFERENCES meeting_series(id),
 title text NOT NULL, start_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
 timezone text NOT NULL DEFAULT 'America/Chicago', room text NOT NULL DEFAULT 'Robotics room',
 subteams text[] NOT NULL DEFAULT '{}', capacity integer CHECK(capacity>0), category text NOT NULL DEFAULT 'Team work',
 notes text NOT NULL DEFAULT '', required boolean NOT NULL DEFAULT false, cancelled boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1, CHECK(end_at>start_at), UNIQUE(series_id,start_at)
);
CREATE INDEX IF NOT EXISTS meetings_time ON meetings(start_at,end_at);
CREATE TABLE IF NOT EXISTS rsvps (
 meeting_id uuid REFERENCES meetings(id), member_id uuid REFERENCES members(id),
 response text NOT NULL CHECK(response IN ('going','maybe','not_going')), planned_start timestamptz, planned_end timestamptz,
 PRIMARY KEY(meeting_id,member_id), CHECK(planned_end IS NULL OR planned_start IS NULL OR planned_end>planned_start)
);
CREATE TABLE IF NOT EXISTS attendance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 start_at timestamptz NOT NULL, end_at timestamptz, source text NOT NULL,
 meeting_id uuid REFERENCES meetings(id), category text NOT NULL DEFAULT 'Team work', note text NOT NULL DEFAULT '',
 subteams text[] NOT NULL DEFAULT '{}', season text NOT NULL,
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','review','void')),
 credited_seconds numeric CHECK(credited_seconds>=0), version integer NOT NULL DEFAULT 1,
 original jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(end_at IS NULL OR end_at>start_at),
 EXCLUDE USING gist (member_id WITH =, tstzrange(start_at,end_at,'[)') WITH &&) WHERE (state<>'void')
);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_one_open ON attendance(member_id) WHERE(end_at IS NULL AND state<>'void');
CREATE INDEX IF NOT EXISTS attendance_time ON attendance(start_at,end_at);
CREATE INDEX IF NOT EXISTS attendance_member ON attendance(member_id,start_at);
CREATE TABLE IF NOT EXISTS adjustments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 seconds numeric NOT NULL CHECK(seconds<>0), effective_at timestamptz NOT NULL, reason text NOT NULL,
 season text NOT NULL, category text NOT NULL DEFAULT 'Team work', subteams text[] NOT NULL DEFAULT '{}',
 voided boolean NOT NULL DEFAULT false, actor_id uuid NOT NULL REFERENCES users(id), version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS corrections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid NOT NULL REFERENCES members(id),
 attendance_id uuid REFERENCES attendance(id), expected_version integer,
 proposed jsonb NOT NULL, reason text NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 response text, reviewer_id uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), reviewed_at timestamptz
);
CREATE TABLE IF NOT EXISTS goals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, member_id uuid REFERENCES members(id), subteam text,
 season text NOT NULL, target_hours numeric NOT NULL CHECK(target_hours>0),
 start_at timestamptz NOT NULL, end_at timestamptz NOT NULL, threshold numeric NOT NULL DEFAULT 80,
 CHECK(end_at>start_at), CHECK(member_id IS NULL OR subteam IS NULL)
);
CREATE TABLE IF NOT EXISTS audit (
 id bigserial PRIMARY KEY, actor_id uuid REFERENCES users(id), operation text NOT NULL,
 target text NOT NULL, before_value jsonb, after_value jsonb, reason text NOT NULL,
 source text NOT NULL, request_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS attendance_events (
 id bigserial PRIMARY KEY, actor_id uuid REFERENCES users(id), member_id uuid REFERENCES members(id),
 action text NOT NULL, request_id text NOT NULL, outcome jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION prevent_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'History is append-only'; END $$;
DROP TRIGGER IF EXISTS audit_immutable ON audit;
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();
DROP TRIGGER IF EXISTS events_immutable ON attendance_events;
CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE ON attendance_events FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation();
CREATE TABLE IF NOT EXISTS idempotency (
 actor_id uuid NOT NULL REFERENCES users(id), key text NOT NULL, fingerprint text NOT NULL,
 result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,key)
);
CREATE TABLE IF NOT EXISTS notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), member_id uuid REFERENCES members(id), title text NOT NULL,
 body text NOT NULL, read_at timestamptz, dedupe text UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS display_credentials (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), label text NOT NULL, token_hash text UNIQUE NOT NULL,
 revoked_at timestamptz, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS room_codes (id integer PRIMARY KEY CHECK(id=1), code_hash text NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS import_rows (fingerprint text PRIMARY KEY, batch_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
