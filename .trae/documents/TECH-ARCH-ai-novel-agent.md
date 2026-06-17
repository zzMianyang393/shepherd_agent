## 1. 架构设计

```mermaid
flowchart TB
  U["个人作者（浏览器）"] --> F["前端（React）"]
  F --> B["后端 API（Express）"]
  B --> DB["PostgreSQL（含 pgvector）"]
  B --> OBJ["对象存储（本地 volume）"]
  B --> LLM["外部大模型 API"]
  B --> W["后台 Worker（同进程或独立容器）"]
  W --> DB
  W --> OBJ
  W --> LLM
```

说明：
- Worker 用于执行长任务（章节生成、质检、抽取、总结、向量入库），避免阻塞 Web 请求
- 任务队列优先采用“基于 PostgreSQL 的队列”（减少外部依赖），确保 Docker 一键部署简单

## 2. 技术说明
- 前端：React@18 + TypeScript + tailwindcss@3 + Vite
- 初始化模板：react-express-ts
- 后端：Express@4（ESM + TypeScript）
- 数据库：PostgreSQL@15（启用 pgvector 扩展）
- 任务队列：PostgreSQL-based job queue（MVP 目标为无 Redis 依赖）
- 部署：Docker + docker-compose（web/api/worker/postgres），本地 volume 持久化数据与导出文件

## 3. 路由定义
| Route | 目的 |
|---|---|
| / | 仪表盘：项目列表、队列概览 |
| /projects/:projectId | 项目工作台：卷/章结构、生成控制 |
| /projects/:projectId/bible | 设定库：人物/地点/势力/物品/规则 |
| /projects/:projectId/studio | 设定工坊：AI 扩写与配角/NPC 批量生成 |
| /projects/:projectId/timeline | 时间线：事件序列与冲突提示 |
| /projects/:projectId/threads | 线索板：伏笔生命周期与引用 |
| /projects/:projectId/chapters/:chapterId | 章节阅读：正文、版本对比 |
| /jobs | 任务列表：运行/失败/重试 |
| /settings | 模型与成本：API Key、预算、参数模板 |

## 4. API 定义（后端存在）

### 4.1 基础类型（TypeScript）
```ts
export type Id = string

export type Project = {
  id: Id
  title: string
  genre: string
  styleGuide: string
  targetTotalWords: number
  createdAt: string
  updatedAt: string
}

export type ChapterStatus = "draft" | "qc" | "published" | "locked"

export type Chapter = {
  id: Id
  projectId: Id
  volumeNo: number
  chapterNo: number
  title: string
  status: ChapterStatus
  publishedVersionId?: Id
  createdAt: string
  updatedAt: string
}

export type JobStatus = "queued" | "running" | "failed" | "succeeded" | "canceled"

export type Job = {
  id: Id
  projectId: Id
  type:
    | "plan_series"
    | "plan_chapter"
    | "draft_scene"
    | "draft_chapter"
    | "qc_chapter"
    | "fix_chapter"
    | "expand_bible_entity"
    | "generate_npc_batch"
    | "extract_canon"
    | "summarize"
    | "embed"
    | "publish"
  status: JobStatus
  inputRef?: string
  outputRef?: string
  errorMessage?: string
  createdAt: string
  updatedAt: string
}
```

### 4.2 API 列表（REST）
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/projects | 项目列表 |
| POST | /api/projects | 新建项目 |
| GET | /api/projects/:projectId | 项目详情 |
| PATCH | /api/projects/:projectId | 更新项目配置 |
| GET | /api/projects/:projectId/chapters | 章节列表 |
| POST | /api/projects/:projectId/chapters:generate-next | 触发“生成下一章”工作流 |
| GET | /api/chapters/:chapterId | 章节元数据 |
| GET | /api/chapters/:chapterId/versions | 版本列表 |
| POST | /api/chapters/:chapterId:rollback | 回滚到某版本 |
| POST | /api/chapters/:chapterId:lock | 锁定章节（禁止后续覆盖） |
| GET | /api/projects/:projectId/bible/entities | 设定实体列表 |
| POST | /api/projects/:projectId/bible/entities | 新建/更新设定实体 |
| POST | /api/bible/entities/:entityId:expand | AI 扩写设定实体（生成候选稿并可采纳） |
| POST | /api/projects/:projectId/bible:npcs-generate | 批量生成配角/NPC 并写入设定库 |
| GET | /api/projects/:projectId/threads | 线索列表 |
| POST | /api/projects/:projectId/threads | 新建线索 |
| PATCH | /api/threads/:threadId | 更新线索状态/回收范围 |
| GET | /api/jobs | 任务列表（支持筛选 projectId/status/type） |
| POST | /api/jobs/:jobId:retry | 重试任务 |
| POST | /api/jobs/:jobId:cancel | 取消任务 |
| GET | /api/settings/model | 获取模型设置（不回传敏感 key） |
| PUT | /api/settings/model | 更新模型设置（写入安全存储/环境变量映射） |

## 5. 服务端架构图
```mermaid
flowchart LR
  C["Controller"] --> S["Service"]
  S --> R["Repository"]
  R --> DB["PostgreSQL"]
  S --> Q["JobQueue"]
  Q --> W["Worker"]
  W --> LLM["LLM API"]
  W --> V["Vector Index"]
  V --> DB
  W --> OBJ["Object Storage"]
```

## 6. 数据模型

### 6.1 数据模型定义（ER）
```mermaid
erDiagram
  PROJECT ||--o{ CHAPTER : has
  CHAPTER ||--o{ CHAPTER_VERSION : has
  PROJECT ||--o{ BIBLE_ENTITY : has
  PROJECT ||--o{ THREAD : has
  THREAD ||--o{ THREAD_EVENT : has
  PROJECT ||--o{ JOB : has
  CHAPTER ||--o{ CANON_EVENT : produces
  PROJECT ||--o{ EMBEDDING_DOC : has

  PROJECT {
    uuid id
    text title
    text genre
    text style_guide
    int target_total_words
    timestamptz created_at
    timestamptz updated_at
  }

  CHAPTER {
    uuid id
    uuid project_id
    int volume_no
    int chapter_no
    text title
    text status
    uuid published_version_id
    timestamptz created_at
    timestamptz updated_at
  }

  CHAPTER_VERSION {
    uuid id
    uuid chapter_id
    int version_no
    text source
    text content_ref
    timestamptz created_at
  }

  BIBLE_ENTITY {
    uuid id
    uuid project_id
    text type
    text name
    jsonb data
    timestamptz created_at
    timestamptz updated_at
  }

  THREAD {
    uuid id
    uuid project_id
    text title
    text status
    int planned_resolve_volume_from
    int planned_resolve_volume_to
    timestamptz created_at
    timestamptz updated_at
  }

  THREAD_EVENT {
    uuid id
    uuid thread_id
    uuid chapter_id
    text action
    text note
    timestamptz created_at
  }

  JOB {
    uuid id
    uuid project_id
    uuid chapter_id
    text type
    text status
    jsonb payload
    text input_ref
    text output_ref
    text error_message
    timestamptz created_at
    timestamptz updated_at
  }

  CANON_EVENT {
    uuid id
    uuid chapter_id
    text kind
    jsonb diff
    timestamptz created_at
  }

  EMBEDDING_DOC {
    uuid id
    uuid project_id
    text doc_type
    uuid source_id
    text content_ref
    vector embedding
    timestamptz created_at
  }
```

### 6.2 数据定义语言（DDL）
```sql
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
```

## 7. Docker 一键部署目标
- 通过 docker-compose 启动：前端/后端/worker/postgres
- 使用 volume 持久化：数据库数据、导出文件、章节正文与中间产物（content_ref 指向文件路径）
- 通过环境变量注入：LLM_API_KEY、LLM_BASE_URL（可选）、模型名、每日预算上限
