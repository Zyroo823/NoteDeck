-- Run after study-records.sql and study-publications.sql with a database backup.
begin;
create table if not exists notedeck_private.like_records partition of notedeck_private.study_records for values in ('setLikes');
alter table notedeck_private.like_records enable row level security;
revoke all on notedeck_private.like_records from public;

create table if not exists notedeck_private.set_likes (
  record_id text primary key,
  user_id text not null,
  set_type text not null check (set_type in ('flashcards', 'practice', 'mock')),
  set_id text not null,
  created_at timestamptz not null,
  unique (user_id, set_type, set_id)
);
alter table notedeck_private.set_likes enable row level security;
revoke all on notedeck_private.set_likes from public;
create index if not exists set_likes_material_idx on notedeck_private.set_likes (set_type, set_id, created_at);
create index if not exists set_likes_period_idx on notedeck_private.set_likes (created_at, set_type, set_id);
alter table notedeck_private.study_publications add column if not exists like_count bigint not null default 0 check (like_count >= 0);
create index if not exists study_publications_rank_idx on notedeck_private.study_publications (like_count desc, kind, set_id)
  where is_public and like_count > 0;

-- The typed index is a projection of the revision-checked study record transaction.
create or replace function notedeck_private.sync_set_likes()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    delete from notedeck_private.set_likes where record_id = old.record_id;
    return old;
  end if;
  insert into notedeck_private.set_likes (record_id, user_id, set_type, set_id, created_at)
  values (new.record_id, new.payload->>'userId', new.payload->>'setType', new.payload->>'setId', (new.payload->>'createdAt')::timestamptz)
  on conflict (record_id) do update set user_id = excluded.user_id, set_type = excluded.set_type,
    set_id = excluded.set_id, created_at = excluded.created_at;
  return new;
end $$;
drop trigger if exists sync_set_likes on notedeck_private.like_records;
create trigger sync_set_likes after insert or update or delete on notedeck_private.like_records
  for each row execute function notedeck_private.sync_set_likes();

create or replace function notedeck_private.refresh_publication_like_count()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op <> 'INSERT' then
    update notedeck_private.study_publications p set like_count =
      (select count(*) from notedeck_private.set_likes l where l.set_type = old.set_type and l.set_id = old.set_id)
    where p.kind = old.set_type and p.set_id = old.set_id;
  end if;
  if tg_op <> 'DELETE' then
    update notedeck_private.study_publications p set like_count =
      (select count(*) from notedeck_private.set_likes l where l.set_type = new.set_type and l.set_id = new.set_id)
    where p.kind = new.set_type and p.set_id = new.set_id;
  end if;
  return null;
end $$;
drop trigger if exists refresh_publication_like_count on notedeck_private.set_likes;
create trigger refresh_publication_like_count after insert or update or delete on notedeck_private.set_likes
  for each row execute function notedeck_private.refresh_publication_like_count();

-- Publishing changes may recreate projection rows. Rehydrate their counts.
create or replace function notedeck_private.initialize_publication_like_count()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  new.like_count := (select count(*) from notedeck_private.set_likes l where l.set_type = new.kind and l.set_id = new.set_id);
  return new;
end $$;
drop trigger if exists initialize_publication_like_count on notedeck_private.study_publications;
create trigger initialize_publication_like_count before insert on notedeck_private.study_publications
  for each row execute function notedeck_private.initialize_publication_like_count();

update notedeck_private.like_records set payload = payload;
update notedeck_private.study_publications p set like_count =
  (select count(*) from notedeck_private.set_likes l where l.set_type = p.kind and l.set_id = p.set_id);
commit;
