/**
 * Schema as idempotent SQL. Kept in code (not a migrations folder) so it ships inside
 * every serverless bundle and can run on a cold start. Add new statements to the end
 * of MIGRATIONS; never edit an entry that has shipped.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    oura_user_id text UNIQUE,
    email text,
    name text NOT NULL DEFAULT '',
    is_demo boolean NOT NULL DEFAULT false,
    household_id uuid,
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    profile jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS households (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invite_code text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS oauth_tokens (
    user_id uuid PRIMARY KEY,
    access_enc text NOT NULL,
    refresh_enc text,
    expires_at timestamptz NOT NULL,
    scope text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS documents (
    user_id uuid NOT NULL,
    type text NOT NULL,
    doc_id text NOT NULL,
    day text NOT NULL,
    data jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, type, doc_id)
  );
  CREATE INDEX IF NOT EXISTS documents_user_type_day ON documents (user_id, type, day);
  CREATE TABLE IF NOT EXISTS daily (
    user_id uuid NOT NULL,
    day text NOT NULL,
    m jsonb NOT NULL,
    PRIMARY KEY (user_id, day)
  );
  CREATE TABLE IF NOT EXISTS heart_days (
    user_id uuid NOT NULL,
    day text NOT NULL,
    samples jsonb NOT NULL,
    hourly jsonb NOT NULL,
    PRIMARY KEY (user_id, day)
  );
  CREATE TABLE IF NOT EXISTS sync_state (
    user_id uuid PRIMARY KEY,
    backfill_cursor text,
    backfill_done boolean NOT NULL DEFAULT false,
    empty_streak integer NOT NULL DEFAULT 0,
    earliest_day text,
    floor_day text,
    last_sync_at timestamptz,
    last_error text,
    skipped jsonb NOT NULL DEFAULT '{}'::jsonb,
    lock_until timestamptz
  );
  CREATE TABLE IF NOT EXISTS experiments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    name text NOT NULL,
    start_day text NOT NULL,
    end_day text,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS experiments_user ON experiments (user_id);
  CREATE TABLE IF NOT EXISTS webhook_subs (
    id text PRIMARY KEY,
    data_type text NOT NULL,
    event_type text NOT NULL,
    expires_at timestamptz
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS battery_days (
    user_id uuid NOT NULL,
    day text NOT NULL,
    samples jsonb NOT NULL,
    PRIMARY KEY (user_id, day)
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS device_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    token_hash text NOT NULL UNIQUE,
    name text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS device_tokens_user ON device_tokens (user_id);
  `,
];
