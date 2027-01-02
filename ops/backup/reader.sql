-- The backup job's own login: it can read everything and write nothing.
-- Run once as the database owner, with the new password in READER_PASSWORD so
-- it never appears on a command line:
--   psql --file=reader.sql
\getenv password READER_PASSWORD
CREATE ROLE bluetape_backup LOGIN PASSWORD :'password' CONNECTION LIMIT 3;
GRANT pg_read_all_data TO bluetape_backup;
ALTER ROLE bluetape_backup SET default_transaction_read_only = on;
