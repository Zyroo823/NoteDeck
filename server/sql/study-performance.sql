-- Run after study-records.sql. Search, likes and leaderboard indexes are defined in their owning migrations.
begin;
create index if not exists study_groups_members_idx on notedeck_private.study_groups using gin ((payload->'memberIds'));
commit;
