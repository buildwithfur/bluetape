-- The backup job's own login: it can read everything and write nothing.
-- Run once as the database owner:
--   psql "$DATABASE_URL" --set=password=... --file=reader.sql
CREATE ROLE bluetape_backup LOGIN PASSWORD :'password' CONNECTION LIMIT 3;
GRANT pg_read_all_data TO bluetape_backup;
ALTER ROLE bluetape_backup SET default_transaction_read_only = on;
