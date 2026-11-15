-- Add stable, unique login IDs without changing accounts, roles, or history.
ALTER TABLE users ADD COLUMN username text;
CREATE UNIQUE INDEX users_username_unique ON users(username);

CREATE FUNCTION allocate_attendance_username(target_member uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE base text; candidate text; suffix integer := 1;
BEGIN
 SELECT left(regexp_replace(lower(first_name),'[^a-z0-9]','','g'),48) || left(regexp_replace(lower(last_name),'[^a-z0-9]','','g'),1)
 INTO base FROM members WHERE id=target_member;
 base := COALESCE(NULLIF(base,''),'member');
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-username:'||base,0));
 candidate := base;
 WHILE EXISTS(SELECT 1 FROM users WHERE username=candidate) LOOP
   suffix := suffix+1;
   candidate := base||suffix::text;
 END LOOP;
 RETURN candidate;
END $$;

DO $$ DECLARE account record; BEGIN
 FOR account IN SELECT id,member_id FROM users ORDER BY created_at,id LOOP
   UPDATE users SET username=allocate_attendance_username(account.member_id) WHERE id=account.id;
 END LOOP;
END $$;

CREATE FUNCTION set_attendance_username() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.username IS NULL OR NEW.username='' THEN
   NEW.username := allocate_attendance_username(NEW.member_id);
 ELSE
   NEW.username := lower(NEW.username);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER users_assign_username BEFORE INSERT OR UPDATE OF username ON users FOR EACH ROW EXECUTE FUNCTION set_attendance_username();
ALTER TABLE users ALTER COLUMN username SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_username_format CHECK(username ~ '^[a-z0-9]{1,60}$');

-- Replace the former default with a renewable one-year inactivity window.
-- Explicit administrator choices other than the old 30-day default are retained.
UPDATE settings SET value=jsonb_set(value,'{sessionDays}','365'),version=version+1 WHERE id=1 AND value->>'sessionDays'='30';
