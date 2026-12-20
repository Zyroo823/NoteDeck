-- Run after study-store.sql with the application stopped and a database backup.
begin;

lock table notedeck_private.study_store in access exclusive mode;
alter table notedeck_private.study_store add column if not exists storage_format integer not null default 1;
alter table notedeck_private.study_store add column if not exists collections text[] not null default '{}';

insert into notedeck_private.study_store (id, state)
values (1, '{"users":[],"studySets":[],"cards":[],"studyGuides":[],"quizAttempts":[],"matchRounds":[],"sprintRounds":[],"generationJobs":[]}'::jsonb)
on conflict (id) do nothing;

create table if not exists notedeck_private.study_records (
  collection text not null,
  record_id text not null,
  ordinal integer not null check (ordinal >= 1),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (collection, record_id)
) partition by list (collection);

create table if not exists notedeck_private.users partition of notedeck_private.study_records for values in ('users');
create table if not exists notedeck_private.folders partition of notedeck_private.study_records for values in ('folders');
create table if not exists notedeck_private.study_groups partition of notedeck_private.study_records for values in ('studyGroups');
create table if not exists notedeck_private.study_sets partition of notedeck_private.study_records for values in ('studySets');
create table if not exists notedeck_private.like_records partition of notedeck_private.study_records for values in ('setLikes');
create table if not exists notedeck_private.report_records partition of notedeck_private.study_records for values in ('reports');
create table if not exists notedeck_private.cards partition of notedeck_private.study_records for values in ('cards');
create table if not exists notedeck_private.study_guides partition of notedeck_private.study_records for values in ('studyGuides');
create table if not exists notedeck_private.quiz_attempts partition of notedeck_private.study_records for values in ('quizAttempts');
create table if not exists notedeck_private.point_transactions partition of notedeck_private.study_records for values in ('pointTransactions');
create table if not exists notedeck_private.match_rounds partition of notedeck_private.study_records for values in ('matchRounds');
create table if not exists notedeck_private.sprint_rounds partition of notedeck_private.study_records for values in ('sprintRounds');
create table if not exists notedeck_private.generation_jobs partition of notedeck_private.study_records for values in ('generationJobs');
create table if not exists notedeck_private.admin_audit partition of notedeck_private.study_records for values in ('adminAudit');

create index if not exists study_records_owner_idx on notedeck_private.study_records ((payload->>'userId'));
create index if not exists study_records_set_idx on notedeck_private.study_records ((payload->>'setId'));

create table if not exists notedeck_private.youtube_recommendations (
  set_id text primary key,
  collection text not null default 'studySets' check (collection = 'studySets'),
  query text not null,
  videos jsonb not null check (jsonb_typeof(videos) = 'array' and jsonb_array_length(videos) <= 5),
  expires_at timestamptz not null,
  foreign key (collection, set_id) references notedeck_private.study_records(collection, record_id) on delete cascade
);
create index if not exists youtube_recommendations_expiry_idx on notedeck_private.youtube_recommendations(expires_at);
alter table notedeck_private.youtube_recommendations enable row level security;

revoke all on all tables in schema notedeck_private from public;
alter table notedeck_private.study_records enable row level security;
do $$
declare child regclass;
begin
  for child in select inhrelid::regclass from pg_inherits where inhparent = 'notedeck_private.study_records'::regclass loop
    execute format('alter table %s enable row level security', child);
  end loop;
end $$;

-- The transaction aborts if a legacy collection, row shape or ID cannot be migrated.
do $$
declare
  legacy jsonb;
  reconstructed jsonb;
begin
  select state into legacy from notedeck_private.study_store where id = 1 and storage_format = 1;
  if not found then return; end if;

  insert into notedeck_private.study_records (collection, record_id, ordinal, payload)
  select key, case when key = 'adminAudit' then ordinal::text else item->>'id' end, ordinal, item
  from jsonb_each(legacy) as collection(key, items)
  cross join lateral jsonb_array_elements(items) with ordinality as entry(item, ordinal);

  select jsonb_object_agg(key, coalesce((
    select jsonb_agg(payload order by ordinal) from notedeck_private.study_records where collection = key
  ), '[]'::jsonb)) into reconstructed from jsonb_object_keys(legacy) as keys(key);
  if reconstructed is distinct from legacy then
    raise exception 'Legacy storage verification failed';
  end if;

  update notedeck_private.study_store
  set collections = array(select jsonb_object_keys(legacy)), storage_format = 2, state = '{}'::jsonb, revision = revision + 1
  where id = 1;
end $$;

-- Prevent a stale application version from restoring the obsolete document.
alter table notedeck_private.study_store drop constraint if exists study_store_record_format_check;
alter table notedeck_private.study_store add constraint study_store_record_format_check
  check (storage_format = 1 or (storage_format = 2 and state = '{}'::jsonb));

commit;
