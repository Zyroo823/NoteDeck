-- Run after study-records.sql, study-publications.sql and study-likes.sql with a backup.
begin;

create table if not exists notedeck_private.saved_set_refs (
  copy_set_id text primary key,
  user_id text not null,
  saved_from text not null,
  kind text not null check (kind in ('flashcards', 'practice', 'mock')),
  owner_name text not null,
  unique (user_id, saved_from, kind)
);
alter table notedeck_private.saved_set_refs enable row level security;
revoke all on notedeck_private.saved_set_refs from public;
create index if not exists saved_set_source_idx on notedeck_private.saved_set_refs (saved_from, kind);
alter table notedeck_private.study_publications add column if not exists save_count bigint not null default 0 check (save_count >= 0);

-- Keep the source ID and credit after deletion of the original study set.
create or replace function notedeck_private.sync_saved_set_refs()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    delete from notedeck_private.saved_set_refs where copy_set_id = old.record_id;
    return old;
  end if;
  if new.payload ? 'savedFrom' then
    insert into notedeck_private.saved_set_refs (copy_set_id, user_id, saved_from, kind, owner_name)
    values (new.record_id, new.payload->>'userId', new.payload->'savedFrom'->>'setId',
      new.payload->'savedFrom'->>'kind', new.payload->'savedFrom'->>'ownerName')
    on conflict (copy_set_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists sync_saved_set_refs on notedeck_private.study_sets;
create trigger sync_saved_set_refs after insert or update or delete on notedeck_private.study_sets
  for each row execute function notedeck_private.sync_saved_set_refs();

create or replace function notedeck_private.refresh_publication_save_count()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    update notedeck_private.study_publications p set save_count =
      (select count(*) from notedeck_private.saved_set_refs r where r.saved_from = old.saved_from and r.kind = old.kind)
    where p.set_id = old.saved_from and p.kind = old.kind;
  else
    update notedeck_private.study_publications p set save_count =
      (select count(*) from notedeck_private.saved_set_refs r where r.saved_from = new.saved_from and r.kind = new.kind)
    where p.set_id = new.saved_from and p.kind = new.kind;
  end if;
  return null;
end $$;
drop trigger if exists refresh_publication_save_count on notedeck_private.saved_set_refs;
create trigger refresh_publication_save_count after insert or delete on notedeck_private.saved_set_refs
  for each row execute function notedeck_private.refresh_publication_save_count();

create or replace function notedeck_private.initialize_publication_save_count()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  new.save_count := (select count(*) from notedeck_private.saved_set_refs r where r.saved_from = new.set_id and r.kind = new.kind);
  return new;
end $$;
drop trigger if exists initialize_publication_save_count on notedeck_private.study_publications;
create trigger initialize_publication_save_count before insert on notedeck_private.study_publications
  for each row execute function notedeck_private.initialize_publication_save_count();

create table if not exists notedeck_private.report_records partition of notedeck_private.study_records for values in ('reports');
alter table notedeck_private.report_records enable row level security;
revoke all on notedeck_private.report_records from public;

create table if not exists notedeck_private.reports (
  id text primary key,
  reporter_id text not null,
  target_type text not null check (target_type in ('users', 'flashcards', 'practice', 'mock')),
  target_id text not null,
  reason text not null check (reason in ('Inappropriate', 'Spam', 'Copyright', 'Incorrect/misleading', 'Other')),
  note text not null default '' check (char_length(note) <= 1000),
  status text not null check (status in ('open', 'dismissed', 'unpublished')),
  created_at timestamptz not null,
  unique (reporter_id, target_type, target_id)
);
alter table notedeck_private.reports enable row level security;
revoke all on notedeck_private.reports from public;
create index if not exists open_reports_target_idx on notedeck_private.reports (target_type, target_id) where status = 'open';

create or replace function notedeck_private.sync_public_reports()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'DELETE' then
    delete from notedeck_private.reports where id = old.record_id;
    return old;
  end if;
  insert into notedeck_private.reports (id, reporter_id, target_type, target_id, reason, note, status, created_at)
  values (new.record_id, new.payload->>'reporterId', new.payload->>'targetType', new.payload->>'targetId',
    new.payload->>'reason', coalesce(new.payload->>'note', ''), new.payload->>'status', (new.payload->>'createdAt')::timestamptz)
  on conflict (id) do update set status = excluded.status;
  return new;
end $$;
drop trigger if exists sync_public_reports on notedeck_private.report_records;
create trigger sync_public_reports after insert or update or delete on notedeck_private.report_records
  for each row execute function notedeck_private.sync_public_reports();

update notedeck_private.study_sets set payload = payload where payload ? 'savedFrom';
update notedeck_private.report_records set payload = payload;
commit;
