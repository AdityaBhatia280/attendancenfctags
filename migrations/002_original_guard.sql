CREATE OR REPLACE FUNCTION preserve_original_attendance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.original IS DISTINCT FROM OLD.original THEN RAISE EXCEPTION 'Original attendance is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER attendance_original_immutable BEFORE UPDATE ON attendance FOR EACH ROW EXECUTE FUNCTION preserve_original_attendance();
