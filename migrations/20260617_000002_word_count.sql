-- 1. Word Count Support
alter table chapter add column if not exists word_count int not null default 0;
alter table chapter_version add column if not exists word_count int not null default 0;

-- 2. Bible Entity Version History
create table if not exists bible_entity_history (
  id bigserial primary key,
  entity_id uuid not null references bible_entity(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Trigger to automatically log bible_entity updates
create or replace function log_bible_entity_change()
returns trigger as $$
begin
  insert into bible_entity_history(entity_id, data, created_at)
  values (new.id, new.data, now());
  return new;
end;
$$ language plpgsql;

drop trigger if exists trigger_log_bible_entity_change on bible_entity;
create trigger trigger_log_bible_entity_change
after insert or update on bible_entity
for each row
execute function log_bible_entity_change();

-- 3. Token Usage and Cost Tracking
create table if not exists token_usage (
  id bigserial primary key,
  project_id uuid null references project(id) on delete cascade,
  job_id uuid null references job(id) on delete set null,
  model text not null,
  prompt_tokens int not null,
  completion_tokens int not null,
  total_tokens int not null,
  cost_usd numeric(10, 6) not null default 0.0,
  created_at timestamptz not null default now()
);
