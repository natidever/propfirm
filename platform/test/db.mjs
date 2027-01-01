// Temporary in-memory Postgres with the parts of Supabase the migrations rely on.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export async function createDb() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create schema storage; grant usage on schema storage to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, unique (bucket_id, name));
    alter table storage.objects enable row level security; grant all on storage.objects to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(file, dir), "utf8"));
  /** Runs one query as a signed-in user, or as a visitor when uid is null. */
  const as = (uid, sql, params) =>
    db.transaction(async (t) => {
      await t.query("select set_config('app.uid', $1, true)", [uid ?? ""]);
      await t.exec(`set local role ${uid ? "authenticated" : "anon"}`);
      return (await t.query(sql, params)).rows;
    });
  const join = async (email, country = "AE") =>
    (await db.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [email, { full_name: "Sam Test", country }])).rows[0].id;
  return { db, as, join };
}
