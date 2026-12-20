-- Run after study-store.sql, then restart the application.
begin;

create table if not exists notedeck_private.user_avatars (
  user_id text primary key,
  avatar_url text not null
);
revoke all on table notedeck_private.user_avatars from public;
alter table notedeck_private.user_avatars enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notedeck-avatars', 'notedeck-avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

commit;
