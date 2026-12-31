import { Pool, type PoolClient } from "pg";

export type Database = Pool;
export const openDatabase = (url: string, max = 10): Database => {
  const pool = new Pool({ connectionString: url, max });
  // A lost idle connection is replaced by itself. Without this it would stop the process.
  pool.on("error", (error) => console.error("database connection lost:", error.message));
  return pool;
};

export const inTransaction = async <T>(
  db: Database,
  act: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await db.connect();
  try {
    await client.query("begin");
    const result = await act(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * In order, and never changed once released. Each one must also work for the version of the hub
 * before it, which still runs while this one is applied (SPEC 10.1).
 */
const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "0001-sharing",
    sql: `
      create extension if not exists pg_trgm;
      -- What others see of a person. It outlives the account, without the name.
      create table profiles (
        id text primary key,
        user_id text unique references "user"(id) on delete set null,
        name text,
        created_at timestamptz not null default now()
      );
      create table objects (
        hash text primary key,
        size integer not null,
        created_at timestamptz not null default now()
      );
      create table roadmaps (
        id text primary key,
        keeper_id text not null references profiles(id),
        title text not null,
        summary text not null,
        language text not null,
        level text not null,
        category text not null,
        hours real not null,
        steps integer not null,
        words text not null,
        search tsvector generated always as (to_tsvector('simple', words)) stored,
        latest integer not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        withdrawn_at timestamptz
      );
      create index roadmaps_search on roadmaps using gin (search);
      create index roadmaps_words on roadmaps using gin (words gin_trgm_ops);
      create index roadmaps_updated on roadmaps (updated_at desc) where withdrawn_at is null;
      create table versions (
        id text primary key,
        roadmap_id text not null references roadmaps(id),
        number integer not null,
        object text not null references objects(hash),
        message text not null,
        author_id text not null references profiles(id),
        created_at timestamptz not null,
        unique (roadmap_id, number)
      );
      create index versions_author on versions (author_id, created_at);
      create table version_objects (
        version_id text not null references versions(id) on delete cascade,
        hash text not null references objects(hash),
        primary key (version_id, hash)
      );
      create table reports (
        id text primary key,
        roadmap_id text not null references roadmaps(id),
        reason text not null,
        details text not null,
        email text,
        created_at timestamptz not null default now(),
        closed_at timestamptz
      );`,
  },
  {
    name: "0002-together",
    sql: `
      alter table profiles
        add column locale text not null default 'en',
        add column mail_direct boolean not null default true,
        add column mail_weekly boolean not null default false,
        add column mail_news boolean not null default false,
        add column mail_key text not null default replace(gen_random_uuid()::text, '-', ''),
        add column weekly_at timestamptz;
      alter table roadmaps
        add column based_on text references roadmaps(id),
        add column removed_at timestamptz,
        add column removed_reason text,
        add column objection text;
      create table suggestions (
        id text primary key,
        roadmap_id text not null references roadmaps(id),
        base_number integer not null,
        object text not null references objects(hash),
        message text not null,
        author_id text not null references profiles(id),
        state text not null default 'open',
        answer text,
        number integer,
        created_at timestamptz not null default now(),
        closed_at timestamptz
      );
      create index suggestions_of on suggestions (roadmap_id, created_at desc);
      create table comments (
        id text primary key,
        roadmap_id text not null references roadmaps(id),
        step_id text not null,
        thread_id text references comments(id),
        author_id text not null references profiles(id),
        body text not null,
        number integer not null,
        solved_by text references comments(id),
        created_at timestamptz not null default now(),
        gone text
      );
      create index comments_of on comments (roadmap_id, step_id, created_at);
      create table companions (
        roadmap_id text not null references roadmaps(id),
        profile_id text not null references profiles(id),
        created_at timestamptz not null default now(),
        primary key (roadmap_id, profile_id)
      );
      create table notices (
        id text primary key,
        profile_id text not null references profiles(id),
        kind text not null,
        actor_id text references profiles(id),
        roadmap_id text references roadmaps(id),
        path text not null,
        body text not null default '',
        created_at timestamptz not null default now(),
        read_at timestamptz,
        mailed_at timestamptz
      );
      create index notices_of on notices (profile_id, created_at desc);
      create index notices_waiting on notices (created_at) where mailed_at is null;
      create table mails (day date primary key, sent integer not null);
      alter table reports add column comment_id text references comments(id),
        add column decision text, add column decided_by text references profiles(id);`,
  },
  {
    name: "0003-meaning-and-drafts",
    sql: `
      create extension if not exists vector;
      alter table roadmaps add column meaning vector(384);
      create table drafts (
        id text primary key,
        file bytea not null,
        created_at timestamptz not null default now()
      );`,
  },
  {
    name: "0004-kept-and-apps",
    sql: `
      -- Copies that somebody keeps here for themselves. Apart from the shared ones on purpose: no
      -- search, card or list of others ever reads this table.
      create table kept (
        key text primary key,
        profile_id text not null references profiles(id) on delete cascade,
        roadmap_id text not null,
        file bytea not null,
        title text not null,
        summary text not null,
        language text not null,
        level text not null,
        hours real not null,
        steps integer not null,
        open boolean not null default false,
        updated_at timestamptz not null default now(),
        unique (profile_id, roadmap_id)
      );
      -- An app that waits until its person says yes in the browser.
      create table app_links (
        code text primary key,
        secret text not null unique,
        name text not null,
        profile_id text references profiles(id) on delete cascade,
        created_at timestamptz not null default now()
      );
      create table app_keys (
        id text primary key,
        profile_id text not null references profiles(id) on delete cascade,
        name text not null,
        secret text not null unique,
        created_at timestamptz not null default now(),
        used_at timestamptz not null default now()
      );
      create index app_keys_of on app_keys (profile_id);`,
  },
  {
    name: "0005-exams-and-wishes",
    sql: `
      -- Old exams beside a roadmap: the private ones, and a copy for everybody where shared is true.
      create table exam_sets (
        owner_id text not null references profiles(id) on delete cascade,
        roadmap_id text not null,
        shared boolean not null,
        papers jsonb not null,
        sorted_by text not null,
        lessons jsonb not null,
        updated_at timestamptz not null default now(),
        primary key (owner_id, roadmap_id, shared)
      );
      create table exam_parts (
        owner_id text not null,
        roadmap_id text not null,
        shared boolean not null,
        part text not null,
        questions text not null,
        primary key (owner_id, roadmap_id, shared, part),
        foreign key (owner_id, roadmap_id, shared) references exam_sets on delete cascade
      );
      create table exam_pictures (
        owner_id text not null,
        roadmap_id text not null,
        shared boolean not null,
        name text not null,
        bytes bytea not null,
        primary key (owner_id, roadmap_id, shared, name),
        foreign key (owner_id, roadmap_id, shared) references exam_sets on delete cascade
      );
      -- What readers would change. Only the reader and the keeper see it.
      create table wishes (
        id text primary key,
        keeper_id text not null references profiles(id) on delete cascade,
        roadmap_id text not null,
        step_id text not null,
        author_id text not null references profiles(id) on delete cascade,
        body text not null,
        path text not null,
        state text not null default 'open',
        created_at timestamptz not null default now(),
        closed_at timestamptz
      );
      create index wishes_of on wishes (keeper_id, roadmap_id, step_id);
      create index wishes_by on wishes (author_id, created_at);`,
  },
];

/** Two servers that start together wait for each other. */
const LOCK = 7_203_115;
export const migrate = async (db: Database, accounts: () => Promise<void>): Promise<string[]> => {
  // The tables of the accounts come first, because profiles point at them.
  await accounts();
  return inTransaction(db, async (client) => {
    await client.query("select pg_advisory_xact_lock($1)", [LOCK]);
    await client.query(
      "create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const { rows } = await client.query<{ name: string }>("select name from migrations");
    const known = new Set(rows.map((r) => r.name));
    const fresh = MIGRATIONS.filter((m) => !known.has(m.name));
    for (const { name, sql } of fresh) {
      await client.query(sql);
      await client.query("insert into migrations (name) values ($1)", [name]);
    }
    return fresh.map((m) => m.name);
  });
};
