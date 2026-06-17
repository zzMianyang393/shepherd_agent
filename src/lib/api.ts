export type ApiResult<T> =
  | { success: true; data: T }
  | { success: false; error: string }

export type Project = {
  id: string
  title: string
  genre: string
  style_guide: string
  target_total_words: number
  word_count?: number
  chapter_count?: number
  created_at: string
  updated_at: string
}

export type Chapter = {
  id: string
  project_id: string
  volume_no: number
  chapter_no: number
  title: string
  status: string
  published_version_id: string | null
  word_count?: number
  created_at: string
  updated_at: string
}

export type ChapterVersion = {
  id: string
  chapter_id: string
  version_no: number
  source: string
  content_ref: string
  word_count?: number
  created_at: string
}

export type BibleEntity = {
  id: string
  project_id: string
  type: string
  name: string
  data: any
  created_at: string
  updated_at: string
}

export type Job = {
  id: string
  project_id: string
  chapter_id: string | null
  type: string
  status: string
  payload: any
  input_ref: string | null
  output_ref: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export type ModelSettings = {
  baseUrl: string
  model: string
  budgetDaily?: number
  overlimitAction?: 'pause' | 'degrade'
  degradedModel?: string
  enableSensitiveCheck?: boolean
  bannedWords?: string
  sensitiveAction?: 'fail' | 'mask'
  hasKey: boolean
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init?.headers || {}),
    },
  })
  const data = (await res.json()) as T
  return data
}

export const api = {
  // Generic
  get: <T>(url: string) => apiFetch<T>(url),
  post: <T>(url: string, body: unknown) =>
    apiFetch<T>(url, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(url: string, body: unknown) =>
    apiFetch<T>(url, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(url: string, body: unknown) =>
    apiFetch<T>(url, { method: 'PATCH', body: JSON.stringify(body) }),

  // Projects
  getProjects: () => apiFetch<ApiResult<Project[]>>('/api/projects'),
  createProject: (payload: {
    title: string
    genre: string
    styleGuide: string
    targetTotalWords: number
  }) =>
    apiFetch<ApiResult<Project>>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getProject: (projectId: string) =>
    apiFetch<ApiResult<Project>>(`/api/projects/${projectId}`),
  patchProject: (
    projectId: string,
    payload: Partial<{
      title: string
      genre: string
      styleGuide: string
      targetTotalWords: number
    }>,
  ) =>
    apiFetch<ApiResult<Project>>(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Chapters
  getChapters: (projectId: string) =>
    apiFetch<ApiResult<Chapter[]>>(`/api/projects/${projectId}/chapters`),
  generateNextChapter: (projectId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(
      `/api/projects/${projectId}/chapters:generate-next`,
      { method: 'POST', body: '{}' },
    ),
  getChapter: (chapterId: string) =>
    apiFetch<ApiResult<Chapter>>(`/api/chapters/${chapterId}`),
  getChapterVersions: (chapterId: string) =>
    apiFetch<ApiResult<ChapterVersion[]>>(`/api/chapters/${chapterId}/versions`),
  getChapterContent: (chapterId: string, versionId?: string) =>
    apiFetch<ApiResult<{ versionId: string; content: string }>>(
      `/api/chapters/${chapterId}/content${versionId ? `?versionId=${encodeURIComponent(versionId)}` : ''}`,
    ),
  lockChapter: (chapterId: string) =>
    apiFetch<ApiResult<unknown>>(`/api/chapters/${chapterId}:lock`, {
      method: 'POST',
      body: '{}',
    }),
  rollbackChapter: (chapterId: string, versionId: string) =>
    apiFetch<ApiResult<{ versionId: string }>>(`/api/chapters/${chapterId}:rollback`, {
      method: 'POST',
      body: JSON.stringify({ versionId }),
    }),

  // Chapter Jobs
  qcChapter: (chapterId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:qc`, {
      method: 'POST',
      body: '{}',
    }),
  fixChapter: (chapterId: string, qcReportRef?: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:fix`, {
      method: 'POST',
      body: JSON.stringify({ qcReportRef }),
    }),
  extractCanon: (chapterId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:extract-canon`, {
      method: 'POST',
      body: '{}',
    }),
  summarizeChapter: (chapterId: string, scope?: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:summarize`, {
      method: 'POST',
      body: JSON.stringify({ scope }),
    }),
  embedChapter: (chapterId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:embed`, {
      method: 'POST',
      body: '{}',
    }),
  publishChapter: (chapterId: string, versionId?: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/chapters/${chapterId}/jobs:publish`, {
      method: 'POST',
      body: JSON.stringify({ versionId }),
    }),

  // Project Jobs
  planSeries: (projectId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/projects/${projectId}/jobs:plan-series`, {
      method: 'POST',
      body: '{}',
    }),
  planChapter: (projectId: string) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/projects/${projectId}/jobs:plan-chapter`, {
      method: 'POST',
      body: '{}',
    }),

  // Bible
  getBibleEntities: (projectId: string, args?: { type?: string; q?: string }) => {
    const qs = new URLSearchParams()
    if (args?.type) qs.set('type', args.type)
    if (args?.q) qs.set('q', args.q)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiFetch<ApiResult<BibleEntity[]>>(
      `/api/projects/${projectId}/bible/entities${suffix}`,
    )
  },
  upsertBibleEntity: (projectId: string, payload: { type: string; name: string; data: any }) =>
    apiFetch<ApiResult<BibleEntity>>(`/api/projects/${projectId}/bible/entities`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  expandBibleEntity: (entityId: string, payload?: { focus?: string; depth?: string; mode?: string }) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/bible/entities/${entityId}:expand`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  generateNpcs: (projectId: string, payload?: { count?: number; archetype?: string }) =>
    apiFetch<ApiResult<{ jobId: string }>>(`/api/projects/${projectId}/bible:npcs-generate`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  // Jobs
  getJobs: (args?: { projectId?: string; status?: string; type?: string; limit?: number }) => {
    const qs = new URLSearchParams()
    if (args?.projectId) qs.set('projectId', args.projectId)
    if (args?.status) qs.set('status', args.status)
    if (args?.type) qs.set('type', args.type)
    if (args?.limit) qs.set('limit', String(args.limit))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return apiFetch<ApiResult<Job[]>>(`/api/jobs${suffix}`)
  },
  retryJob: (jobId: string) =>
    apiFetch<ApiResult<unknown>>(`/api/jobs/${jobId}:retry`, { method: 'POST', body: '{}' }),
  cancelJob: (jobId: string) =>
    apiFetch<ApiResult<unknown>>(`/api/jobs/${jobId}:cancel`, { method: 'POST', body: '{}' }),

  // Settings
  getModelSettings: () => apiFetch<ApiResult<ModelSettings>>('/api/settings/model'),
  setModelSettings: (payload: Partial<{ baseUrl: string; model: string; apiKey: string; budgetDaily: number; overlimitAction?: string; degradedModel?: string; enableSensitiveCheck?: boolean; bannedWords?: string; sensitiveAction?: string }>) =>
    apiFetch<ApiResult<ModelSettings>>('/api/settings/model', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Timeline
  getTimelineEvents: (projectId: string) =>
    apiFetch<ApiResult<any[]>>(`/api/projects/${projectId}/timeline/events`),

  // Threads
  getThreads: (projectId: string) =>
    apiFetch<ApiResult<any[]>>(`/api/projects/${projectId}/threads`),
  createThread: (projectId: string, payload: { title: string; status?: string; plannedResolveVolumeFrom?: number; plannedResolveVolumeTo?: number }) =>
    apiFetch<ApiResult<any>>(`/api/projects/${projectId}/threads`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  patchThread: (threadId: string, payload: { title?: string; status?: string; plannedResolveVolumeFrom?: number; plannedResolveVolumeTo?: number }) =>
    apiFetch<ApiResult<any>>(`/api/threads/${threadId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getThreadEvents: (threadId: string) =>
    apiFetch<ApiResult<any[]>>(`/api/threads/${threadId}/events`),
  addThreadEvent: (threadId: string, payload: { chapterId?: string; action: string; note?: string }) =>
    apiFetch<ApiResult<any>>(`/api/threads/${threadId}/events`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // New routes
  getJobOutput: (jobId: string) => apiFetch<ApiResult<any>>(`/api/jobs/${jobId}/output`),
  adoptBibleEntity: (entityId: string, jobId: string) =>
    apiFetch<ApiResult<unknown>>(`/api/bible/entities/${entityId}/adopt`, {
      method: 'POST',
      body: JSON.stringify({ jobId }),
    }),
  getBibleEntityHistory: (entityId: string) =>
    apiFetch<ApiResult<any[]>>(`/api/bible/entities/${entityId}/history`),
  restoreBibleEntityHistory: (entityId: string, historyId: string) =>
    apiFetch<ApiResult<any>>(`/api/bible/entities/${entityId}/restore`, {
      method: 'POST',
      body: JSON.stringify({ historyId }),
    }),
  getProjectTokenStats: (projectId: string) =>
    apiFetch<ApiResult<any>>(`/api/projects/${projectId}/token-stats`),
}
