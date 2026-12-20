-- Run after study-records.sql with a database backup.
-- Group records remain the revision-checked source of truth. The typed
-- tables are projections maintained in the same transaction.
begin;

create table if not exists notedeck_private.group_chat_messages (
  group_id text not null,
  message_id text not null,
  deleted_at timestamptz,
  deleted_by text,
  edited_at timestamptz,
  reply_to_id text,
  pinned boolean not null default false,
  primary key (group_id, message_id)
);

create table if not exists notedeck_private.message_reactions (
  group_id text not null,
  message_id text not null,
  user_id text not null,
  emoji text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '😡')),
  primary key (message_id, user_id),
  foreign key (group_id, message_id)
    references notedeck_private.group_chat_messages(group_id, message_id) on delete cascade
);

alter table notedeck_private.group_chat_messages enable row level security;
alter table notedeck_private.message_reactions enable row level security;
revoke all on notedeck_private.group_chat_messages, notedeck_private.message_reactions from public;

create or replace function notedeck_private.sync_group_chat()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'UPDATE' and old.payload->'messages' is not distinct from new.payload->'messages' then
    return new;
  end if;
  if tg_op <> 'INSERT' then
    delete from notedeck_private.group_chat_messages where group_id = old.record_id;
  end if;
  if tg_op = 'DELETE' then return old; end if;

  insert into notedeck_private.group_chat_messages
    (group_id, message_id, deleted_at, deleted_by, edited_at, reply_to_id, pinned)
  select new.record_id, m->>'id', (m->>'deletedAt')::timestamptz, m->>'deletedBy',
    (m->>'editedAt')::timestamptz, m->>'replyToId', coalesce((m->>'pinned')::boolean, false)
  from jsonb_array_elements(coalesce(new.payload->'messages', '[]'::jsonb)) as message(m);

  insert into notedeck_private.message_reactions (group_id, message_id, user_id, emoji)
  select new.record_id, m->>'id', r->>'userId', r->>'emoji'
  from jsonb_array_elements(coalesce(new.payload->'messages', '[]'::jsonb)) as message(m)
  cross join lateral jsonb_array_elements(coalesce(m->'reactions', '[]'::jsonb)) as reaction(r)
  where m->>'deletedAt' is null;

  return new;
end $$;

drop trigger if exists sync_group_chat on notedeck_private.study_groups;
create trigger sync_group_chat after insert or update or delete on notedeck_private.study_groups
  for each row execute function notedeck_private.sync_group_chat();

-- Rebuild from legacy group records. Existing messages need no JSON changes.
delete from notedeck_private.group_chat_messages;
insert into notedeck_private.group_chat_messages
  (group_id, message_id, deleted_at, deleted_by, edited_at, reply_to_id, pinned)
select g.record_id, m->>'id', (m->>'deletedAt')::timestamptz, m->>'deletedBy',
  (m->>'editedAt')::timestamptz, m->>'replyToId', coalesce((m->>'pinned')::boolean, false)
from notedeck_private.study_groups g
cross join lateral jsonb_array_elements(coalesce(g.payload->'messages', '[]'::jsonb)) as message(m);

insert into notedeck_private.message_reactions (group_id, message_id, user_id, emoji)
select g.record_id, m->>'id', r->>'userId', r->>'emoji'
from notedeck_private.study_groups g
cross join lateral jsonb_array_elements(coalesce(g.payload->'messages', '[]'::jsonb)) as message(m)
cross join lateral jsonb_array_elements(coalesce(m->'reactions', '[]'::jsonb)) as reaction(r)
where m->>'deletedAt' is null;

commit;
