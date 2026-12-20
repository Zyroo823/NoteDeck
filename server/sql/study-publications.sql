-- Run after study-records.sql. Existing material has no public metadata.
begin;
create extension if not exists pg_trgm;
set local search_path = pg_catalog, public, extensions;

create table if not exists notedeck_private.study_publications (
  set_id text not null,
  kind text not null check (kind in ('flashcards', 'practice', 'mock')),
  is_public boolean not null default false,
  published_at timestamptz,
  description text not null default '',
  tags text[] not null default '{}',
  title text not null,
  primary key (set_id, kind)
);
alter table notedeck_private.study_publications enable row level security;
revoke all on notedeck_private.study_publications from public;

-- The existing record transaction is the source of truth, including deletes.
create or replace function notedeck_private.sync_study_publications()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    delete from notedeck_private.study_publications where set_id = old.record_id;
    return old;
  end if;
  delete from notedeck_private.study_publications where set_id = new.record_id;
  insert into notedeck_private.study_publications
    (set_id, kind, is_public, published_at, description, tags, title)
  select new.record_id, key, coalesce((value->>'is_public')::boolean, false),
    (value->>'published_at')::timestamptz, coalesce(value->>'description', ''),
    array(select jsonb_array_elements_text(coalesce(value->'tags', '[]'::jsonb))),
    new.payload->>'title'
  from jsonb_each(coalesce(new.payload->'publications', '{}'::jsonb))
  where key in ('flashcards', 'practice', 'mock');
  return new;
end $$;

drop trigger if exists sync_study_publications on notedeck_private.study_sets;
create trigger sync_study_publications after insert or update or delete
  on notedeck_private.study_sets for each row
  execute function notedeck_private.sync_study_publications();

-- Backfill metadata if it was saved in the legacy format before migration.
update notedeck_private.study_sets set payload = payload
where payload ? 'publications';

create index if not exists study_publications_title_idx
  on notedeck_private.study_publications using gin (title gin_trgm_ops) where is_public;
-- array-to-text is not immutable, so index a stored text projection.
create or replace function notedeck_private.publication_tags_text(tags text[])
returns text language sql immutable parallel safe set search_path = pg_catalog
as $$ select array_to_string(tags, ' ') $$;
create index if not exists study_publications_tags_idx
  on notedeck_private.study_publications using gin
  (notedeck_private.publication_tags_text(tags) gin_trgm_ops) where is_public;
create index if not exists discovery_user_name_idx
  on notedeck_private.users using gin ((payload->>'name') gin_trgm_ops);
commit;
