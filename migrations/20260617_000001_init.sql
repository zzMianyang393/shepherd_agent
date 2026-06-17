create extension if not exists vector;

create table if not exists project (
  id uuid primary key,
  title text not null,
  genre text not null,
  style_guide text not null,
  target_total_words int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists chapter (
  id uuid primary key,
  project_id uuid not null references project(id) on delete cascade,
  volume_no int not null,
  chapter_no int not null,
  title text not null,
  status text not null,
  published_version_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, volume_no, chapter_no)
);

create index if not exists idx_chapter_project on chapter(project_id);

create table if not exists chapter_version (
  id uuid primary key,
  chapter_id uuid not null references chapter(id) on delete cascade,
  version_no int not null,
  source text not null,
  content_ref text not null,
  created_at timestamptz not null default now(),
  unique(chapter_id, version_no)
);

create index if not exists idx_chapter_version_chapter on chapter_version(chapter_id);

create table if not exists bible_entity (
  id uuid primary key,
  project_id uuid not null references project(id) on delete cascade,
  type text not null,
  name text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, type, name)
);

create index if not exists idx_bible_entity_project on bible_entity(project_id);

create table if not exists thread (
  id uuid primary key,
  project_id uuid not null references project(id) on delete cascade,
  title text not null,
  status text not null,
  planned_resolve_volume_from int null,
  planned_resolve_volume_to int null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_thread_project on thread(project_id);

create table if not exists thread_event (
  id uuid primary key,
  thread_id uuid not null references thread(id) on delete cascade,
  chapter_id uuid null references chapter(id) on delete set null,
  action text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_thread_event_thread on thread_event(thread_id);

create table if not exists job (
  id uuid primary key,
  project_id uuid not null references project(id) on delete cascade,
  chapter_id uuid null references chapter(id) on delete set null,
  type text not null,
  status text not null,
  payload jsonb not null default '{}'::jsonb,
  input_ref text null,
  output_ref text null,
  error_message text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_job_project on job(project_id);
create index if not exists idx_job_status on job(status);
create index if not exists idx_job_type on job(type);

create table if not exists canon_event (
  id uuid primary key,
  chapter_id uuid not null references chapter(id) on delete cascade,
  kind text not null,
  diff jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_canon_event_chapter on canon_event(chapter_id);

create table if not exists embedding_doc (
  id uuid primary key,
  project_id uuid not null references project(id) on delete cascade,
  doc_type text not null,
  source_id uuid null,
  content_ref text not null,
  embedding vector(1536),
  created_at timestamptz not null default now()
);

create index if not exists idx_embedding_doc_project on embedding_doc(project_id);

create table if not exists app_setting (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
