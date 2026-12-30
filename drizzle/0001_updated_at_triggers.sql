CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS photos_set_updated_at ON photos;
--> statement-breakpoint
CREATE TRIGGER photos_set_updated_at
BEFORE UPDATE ON photos
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
DROP TRIGGER IF EXISTS photo_jobs_set_updated_at ON photo_jobs;
--> statement-breakpoint
CREATE TRIGGER photo_jobs_set_updated_at
BEFORE UPDATE ON photo_jobs
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
