-- Read-only database role for the serving core. setup.sh runs this as the owner.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'remix_reel_reader') THEN CREATE ROLE remix_reel_reader LOGIN; END IF;
END $$;
ALTER ROLE remix_reel_reader PASSWORD :'password';
ALTER ROLE remix_reel_reader SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE arkhiv TO remix_reel_reader;
GRANT USAGE ON SCHEMA public TO remix_reel_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO remix_reel_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE arkhiv IN SCHEMA public GRANT SELECT ON TABLES TO remix_reel_reader;
