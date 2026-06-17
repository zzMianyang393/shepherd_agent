import crypto from 'crypto'
import { getPool } from './db.js'
import { migrate } from './migrate.js'
import { chatJson, chatText } from './llm.js'
import {
  claimNextJob,
  markJobFailed,
  markJobSucceeded,
  type JobRow,
} from './jobQueue.js'
import { readText, writeText } from './storage.js'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// ─── plan_series ────────────────────────────────────────────────────────────────
// 基于项目信息生成系列总纲与分卷规划，写入 job output_ref
async function processPlanSeries(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const projectRes = await pool.query('select * from project where id = $1', [job.project_id])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Project not found')

  const content = await chatText([
    {
      role: 'system',
      content:
        '你是长篇连载小说策划引擎。输出 Markdown 正文，包含系列总纲、核心主线、分卷规划。每卷需有卷名、核心冲突、预期章节数。中文输出。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'plan_series',
        project: {
          title: project.title,
          genre: project.genre,
          styleGuide: project.style_guide,
          targetTotalWords: project.target_total_words,
        },
        requirements: [
          '系列总纲：核心主线、核心人物关系图（文字描述）、禁忌与边界',
          '至少规划 5 卷，含卷名、核心事件、起止章节范围、预期字数',
          '每卷列出 3-5 个核心情节点',
        ],
      }),
    },
  ], job.project_id, job.id)

  const outputRef = `projects/${job.project_id}/series_plan_${job.id}.md`
  await writeText(outputRef, content.trim())
  return outputRef
}

// ─── plan_chapter ──────────────────────────────────────────────────────────────
async function processPlanChapter(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const projectRes = await pool.query('select * from project where id = $1', [job.project_id])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Project not found')

  // 获取已发布章节数
  const maxRes = await pool.query<{ max: number }>(
    "select coalesce(max(chapter_no), 0) as max from chapter where project_id = $1 and volume_no = 1 and status = 'published'",
    [job.project_id],
  )
  const nextChapterNo = Number(maxRes.rows[0]?.max || 0) + 1

  // 获取最近章节摘要作为上下文
  const recentVersions = await pool.query(
    `select cv.* from chapter_version cv
     join chapter c on cv.chapter_id = c.id
     where c.project_id = $1 and c.status = 'published'
     order by cv.created_at desc limit 3`,
    [job.project_id],
  )
  const recentContexts = await Promise.all(
    recentVersions.rows.map(async (v) => {
      const text = await readText(v.content_ref).catch(() => '')
      return `=== 章节 v${v.version_no} ===\n${text.slice(0, 500)}`
    }),
  )

  // 获取设定实体
  const entitiesRes = await pool.query(
    "select * from bible_entity where project_id = $1 order by type asc limit 20",
    [job.project_id],
  )

  const content = await chatText([
    {
      role: 'system',
      content:
        '你是长篇连载小说大纲生成引擎。输出 JSON 对象：{"chapterOutline":{"title":"...","scenes":[{"sceneNo":1,"summary":"场景摘要","keyEvents":["事件1","事件2"],"settingRefs":["人物A","地点B"]},...]}}，不要输出多余文字。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'plan_chapter',
        project: {
          title: project.title,
          genre: project.genre,
          styleGuide: project.style_guide,
        },
        chapter: {
          volumeNo: 1,
          chapterNo: nextChapterNo,
        },
        recentContexts,
        existingEntities: entitiesRes.rows.map((e) => ({ type: e.type, name: e.name, data: e.data })),
        requirements: [
          '生成章节标题（简短有力）',
          '将章节拆分为 3-6 个场景，每个场景有摘要、关键事件列表、引用设定（人物/地点）',
          '每个场景结尾需有钩子，连接下一场景',
          '章节结尾需有强钩子，吸引继续阅读',
        ],
      }),
    },
  ], job.project_id, job.id)

  let outline: any = {}
  try {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start >= 0 && end > start) {
      outline = JSON.parse(content.slice(start, end + 1))
    }
  } catch {
    outline = { chapterOutline: { title: `第${nextChapterNo}章`, raw: content } }
  }

  const outputRef = `projects/${job.project_id}/chapters/planning/chapter_${nextChapterNo}_${job.id}.json`
  await writeText(outputRef, JSON.stringify(outline, null, 2))
  return outputRef
}

// ─── draft_scene ───────────────────────────────────────────────────────────────
async function processDraftScene(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { sceneNo, sceneSummary, projectId } = job.payload || {}
  if (!projectId) throw new Error('Missing projectId in payload')

  const projectRes = await pool.query('select * from project where id = $1', [projectId])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Project not found')

  const content = await chatText([
    {
      role: 'system',
      content:
        '你是长篇连载小说场景写作引擎。输出 Markdown 正文，不要出现"作为AI"等措辞，中文输出。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'draft_scene',
        project: { title: project.title, genre: project.genre, styleGuide: project.style_guide },
        scene: { sceneNo, summary: sceneSummary },
        requirements: [
          '至少 800 字，有明确的人物行动与对话',
          '推进情节，不要过度描写心理',
          '结尾留钩子，为下一场景铺垫',
        ],
      }),
    },
  ], projectId, job.id)

  const outputRef = `projects/${projectId}/scenes/scene_${sceneNo}_${job.id}.md`
  await writeText(outputRef, content.trim())
  return outputRef
}

// ─── qc_chapter ────────────────────────────────────────────────────────────────
async function processQcChapter(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')

  const projectRes = await pool.query('select * from project where id = $1', [chapter.project_id])
  const project = projectRes.rows[0]

  // 读取当前版本正文
  let content = ''
  if (chapter.published_version_id) {
    const vRes = await pool.query('select content_ref from chapter_version where id = $1', [
      chapter.published_version_id,
    ])
    if (vRes.rows[0]) {
      content = await readText(vRes.rows[0].content_ref).catch(() => '')
    }
  }

  // 获取设定实体
  const entitiesRes = await pool.query(
    "select * from bible_entity where project_id = $1 limit 30",
    [chapter.project_id],
  )

  const report = await chatJson<{
    issues: Array<{ type: string; severity: string; description: string; location?: string }>
    suggestions: string[]
  }>([
    {
      role: 'system',
      content:
        '你是小说质检引擎。只输出 JSON 对象：{"issues":[{"type":"consistency|repeat|plot|logic","severity":"high|medium|low","description":"...","location":"第X段"}],...,"suggestions":["建议1","建议2"]}，不要输出多余文字。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'qc_chapter',
        chapter: { id: chapterId, title: chapter.title, volumeNo: chapter.volume_no, chapterNo: chapter.chapter_no },
        project: { title: project?.title, styleGuide: project?.style_guide },
        entities: entitiesRes.rows.map((e) => ({ type: e.type, name: e.name, data: e.data })),
        content: content.slice(0, 4000),
        requirements: [
          '一致性检查：人物外貌/性格/动机前后矛盾，地点/时间线矛盾',
          '重复句式检查：连续三句结构相同，口癖重复超过3次',
          '伏笔检查：之前埋下的线索是否在本章有呼应（无伏笔也报告）',
          '逻辑检查：人物行动是否合理，对话是否推动情节',
          '节奏建议：是否有过长描写导致节奏拖沓',
        ],
      }),
    },
  ], chapter.project_id, job.id)

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/qc_${job.id}.json`
  await writeText(outputRef, JSON.stringify(report, null, 2))

  // 将质检结果写入 canon_event
  const issueTypes = ['consistency', 'repeat', 'plot', 'logic']
  for (const issue of report.issues || []) {
    if (issueTypes.includes(issue.type)) {
      const id = crypto.randomUUID()
      await pool.query(
        `insert into canon_event(id, chapter_id, kind, diff, created_at)
         values ($1, $2, $3, $4::jsonb, now())
         on conflict do nothing`,
        [id, chapterId, `qc_${issue.type}`, JSON.stringify(issue)],
      )
    }
  }

  return outputRef
}

// ─── fix_chapter ───────────────────────────────────────────────────────────────
async function processFixChapter(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId, qcReportRef } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')

  const projectRes = await pool.query('select * from project where id = $1', [chapter.project_id])
  const project = projectRes.rows[0]

  let currentContent = ''
  if (chapter.published_version_id) {
    const vRes = await pool.query('select content_ref from chapter_version where id = $1', [
      chapter.published_version_id,
    ])
    if (vRes.rows[0]) {
      currentContent = await readText(vRes.rows[0].content_ref).catch(() => '')
    }
  }

  let qcReport: any = {}
  if (qcReportRef) {
    try {
      const raw = await readText(qcReportRef)
      qcReport = JSON.parse(raw)
    } catch { /* ignore */ }
  }

  const fixed = await chatText([
    {
      role: 'system',
      content:
        '你是小说修改引擎。输出 Markdown 正文，修复指出的问题，保持原有文风。中文输出。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'fix_chapter',
        chapter: { title: chapter.title, volumeNo: chapter.volume_no, chapterNo: chapter.chapter_no },
        project: { title: project?.title, genre: project?.genre, styleGuide: project?.style_guide },
        originalContent: currentContent.slice(0, 4000),
        qcReport,
        requirements: [
          '严格修复 qc_report 中指出的所有 high/medium 级别问题',
          '保留原章节结构 and 有价值的段落',
          '不要添加新的不一致性',
        ],
      }),
    },
  ], chapter.project_id, job.id)

  // 写入新版本
  const versionId = crypto.randomUUID()
  const contentRef = `projects/${chapter.project_id}/chapters/${chapterId}/v_fix_${job.id}.md`
  await writeText(contentRef, fixed.trim())
  const wordCount = fixed ? fixed.replace(/\s/g, '').length : 0

  const nextVersionRes = await pool.query<{ max: number }>(
    'select coalesce(max(version_no), 0) as max from chapter_version where chapter_id = $1',
    [chapterId],
  )
  const nextVersionNo = Number(nextVersionRes.rows[0]?.max || 0) + 1

  await pool.query(
    `insert into chapter_version(id, chapter_id, version_no, source, content_ref, word_count, created_at)
     values ($1, $2, $3, $4, $5, $6, now())`,
    [versionId, chapterId, nextVersionNo, 'fix', contentRef, wordCount],
  )

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/fix_${job.id}.json`
  await writeText(outputRef, JSON.stringify({ versionId, contentRef }, null, 2))
  return outputRef
}

// ─── extract_canon ─────────────────────────────────────────────────────────────
async function processExtractCanon(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')

  let content = ''
  if (chapter.published_version_id) {
    const vRes = await pool.query('select content_ref from chapter_version where id = $1', [
      chapter.published_version_id,
    ])
    if (vRes.rows[0]) {
      content = await readText(vRes.rows[0].content_ref).catch(() => '')
    }
  }

  const extracted = await chatJson<{
    facts: Array<{ kind: string; subject: string; detail: string; significance: string }>
    relationships: Array<{ from: string; to: string; type: string; detail: string }>
    items: Array<{ name: string; owner?: string; status: string }>
    locations: Array<{ name: string; chapter: string; description: string }>
  }>([
    {
      role: 'system',
      content:
        '你是小说事实抽取引擎。只输出 JSON，不要输出多余文字。格式：{"facts":[{"kind":"fact|rule|status_change","subject":"主体","detail":"详情","significance":"意义"}],"relationships":[{"from":"人物A","to":"人物B","type":"relation_type","detail":"详情"}],"items":[{"name":"物品名","owner":"拥有者（可选）","status":"物品状态"}],"locations":[{"name":"地点名","chapter":"场景位置","description":"描述"}]}',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'extract_canon',
        chapter: { title: chapter.title, volumeNo: chapter.volume_no, chapterNo: chapter.chapter_no },
        content: content.slice(0, 5000),
      }),
    },
  ], chapter.project_id, job.id)

  // 写入 canon_event 表
  const events: any[] = []

  for (const fact of extracted.facts || []) {
    const id = crypto.randomUUID()
    await pool.query(
      `insert into canon_event(id, chapter_id, kind, diff, created_at)
       values ($1, $2, $3, $4::jsonb, now())`,
      [id, chapterId, fact.kind || 'fact', JSON.stringify(fact)],
    )
    events.push(fact)
  }

  for (const rel of extracted.relationships || []) {
    const id = crypto.randomUUID()
    await pool.query(
      `insert into canon_event(id, chapter_id, kind, diff, created_at)
       values ($1, $2, 'relationship', $3::jsonb, now())`,
      [id, chapterId, JSON.stringify(rel)],
    )
  }

  for (const item of extracted.items || []) {
    const id = crypto.randomUUID()
    await pool.query(
      `insert into canon_event(id, chapter_id, kind, diff, created_at)
       values ($1, $2, 'item', $3::jsonb, now())`,
      [id, chapterId, JSON.stringify(item)],
    )
  }

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/canon_${job.id}.json`
  await writeText(outputRef, JSON.stringify(extracted, null, 2))
  return outputRef
}

// ─── summarize ─────────────────────────────────────────────────────────────────
async function processSummarize(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId, scope } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')

  // 收集上下文章节（当前章 + 前2章 + 后1章如果有的话）
  const neighborsRes = await pool.query(
    `select cv.*, c.title, c.chapter_no, c.volume_no from chapter_version cv
     join chapter c on cv.chapter_id = c.id
     where c.project_id = $1 and c.status = 'published'
     and (c.id = $2 or c.chapter_no between $3 - 2 and $3 + 1)
     order by c.volume_no asc, c.chapter_no asc`,
    [chapter.project_id, chapterId, chapter.chapter_no],
  )

  const contextTexts = await Promise.all(
    neighborsRes.rows.map(async (v) => {
      const text = await readText(v.content_ref).catch(() => '')
      return `=== 卷${v.volume_no} 第${v.chapter_no}章 · ${v.title} ===\n${text.slice(0, 800)}`
    }),
  )

  const summary = await chatText([
    {
      role: 'system',
      content:
        '你是小说总结引擎。输出 Markdown，包含：本章摘要（200字）、人物状态变化、伏笔推进、关键事件、下章悬念。中文输出。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        task: 'summarize',
        scope: scope || 'chapter',
        context: contextTexts,
        requirements: [
          '本章发生了什么（200字内）',
          '人物状态变化（性格/关系/目标）',
          '伏笔推进情况',
          '为下一章留下的悬念',
          '如果 scope=volume，还需包含全卷事件脉络',
        ],
      }),
    },
  ], chapter.project_id, job.id)

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/summary_${scope || 'chapter'}_${job.id}.md`
  await writeText(outputRef, summary.trim())
  return outputRef
}

// ─── embed ─────────────────────────────────────────────────────────────────────
async function processEmbed(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')

  let content = ''
  if (chapter.published_version_id) {
    const vRes = await pool.query('select content_ref from chapter_version where id = $1', [
      chapter.published_version_id,
    ])
    if (vRes.rows[0]) {
      content = await readText(vRes.rows[0].content_ref).catch(() => '')
    }
  }

  // 按场景分段，每段单独 embed
  const scenes = content.split(/\n\n+/).filter((s) => s.trim().length > 50)
  const results: string[] = []

  for (let i = 0; i < scenes.length; i++) {
    const sceneText = scenes[i].trim()
    const id = crypto.randomUUID()

    // MVP：简单将文本写入 embedding_doc，vector 列在 pgvector 支持下可后续补充
    // 这里先跳过实际的向量计算（需要 embedding API），仅记录文档引用
    await pool.query(
      `insert into embedding_doc(id, project_id, doc_type, source_id, content_ref, created_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict do nothing`,
      [
        id,
        chapter.project_id,
        'chapter_scene',
        chapterId,
        `projects/${chapter.project_id}/chapters/${chapterId}/scenes/s${i + 1}.txt`,
      ],
    )

    // 将分段写入文件
    const sceneRef = `projects/${chapter.project_id}/chapters/${chapterId}/scenes/s${i + 1}.txt`
    await writeText(sceneRef, sceneText)
    results.push(sceneRef)
  }

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/embed_${job.id}.json`
  await writeText(outputRef, JSON.stringify({ sceneCount: results.length, scenes: results }, null, 2))
  return outputRef
}

// ─── publish ───────────────────────────────────────────────────────────────────
async function processPublish(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { chapterId, versionId } = job.payload || {}
  if (!chapterId) throw new Error('Missing chapterId')

  const chapterRes = await pool.query('select * from chapter where id = $1', [chapterId])
  const chapter = chapterRes.rows[0]
  if (!chapter) throw new Error('Chapter not found')
  if (chapter.status === 'locked') throw new Error('Chapter is locked')

  // 如果指定了 versionId，使用指定版本；否则用最新的
  let targetVersionId = versionId
  if (!targetVersionId) {
    const latest = await pool.query(
      'select id from chapter_version where chapter_id = $1 order by version_no desc limit 1',
      [chapterId],
    )
    targetVersionId = latest.rows[0]?.id
  }
  if (!targetVersionId) throw new Error('No version found to publish')

  const vRes = await pool.query('select content_ref from chapter_version where id = $1', [targetVersionId])
  let wordCount = 0
  if (vRes.rows[0]) {
    const content = await readText(vRes.rows[0].content_ref).catch(() => '')
    wordCount = content ? content.replace(/\s/g, '').length : 0
  }

  await pool.query(
    `update chapter set published_version_id = $2, status = 'published', word_count = $3, updated_at = now()
     where id = $1`,
    [chapterId, targetVersionId, wordCount],
  )

  const outputRef = `projects/${chapter.project_id}/chapters/${chapterId}/publish_${job.id}.json`
  await writeText(outputRef, JSON.stringify({ chapterId, versionId: targetVersionId }, null, 2))
  return outputRef
}

// ─── 路由分发 ──────────────────────────────────────────────────────────────────
async function processJob(job: JobRow): Promise<string | undefined> {
  if (job.type === 'expand_bible_entity') return await processExpandBibleEntity(job)
  if (job.type === 'generate_npc_batch') return await processGenerateNpcBatch(job)
  if (job.type === 'draft_chapter') return await processDraftChapter(job)
  if (job.type === 'plan_series') return await processPlanSeries(job)
  if (job.type === 'plan_chapter') return await processPlanChapter(job)
  if (job.type === 'draft_scene') return await processDraftScene(job)
  if (job.type === 'qc_chapter') return await processQcChapter(job)
  if (job.type === 'fix_chapter') return await processFixChapter(job)
  if (job.type === 'extract_canon') return await processExtractCanon(job)
  if (job.type === 'summarize') return await processSummarize(job)
  if (job.type === 'embed') return await processEmbed(job)
  if (job.type === 'publish') return await processPublish(job)
  throw new Error(`Unsupported job type: ${job.type}`)
}

// ─── 主循环 ────────────────────────────────────────────────────────────────────
async function loop(): Promise<void> {
  await migrate()

  for (;;) {
    const job = await claimNextJob()
    if (!job) {
      await sleep(1200)
      continue
    }
    try {
      const outputRef = await processJob(job)
      await markJobSucceeded({ jobId: job.id, outputRef })
    } catch (e) {
      await markJobFailed({
        jobId: job.id,
        errorMessage: e instanceof Error ? e.message : String(e),
      })
    }
  }
}

await loop()

// ─── 以下是已实现的旧函数（保留） ─────────────────────────────────────────────
async function processExpandBibleEntity(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { entityId, focus, depth, mode } = job.payload || {}
  if (!entityId) throw new Error('Missing entityId')

  const entityRes = await pool.query('select * from bible_entity where id = $1', [entityId])
  const entity = entityRes.rows[0]
  if (!entity) throw new Error('Entity not found')

  const expanded = await chatJson<Record<string, any>>([
    {
      role: 'system',
      content:
        '你是小说设定编辑。只输出 JSON 对象，不要输出多余文字。JSON 需可直接解析。',
    },
    {
      role: 'user',
      content: JSON.stringify(
        {
          task: 'expand_bible_entity',
          type: entity.type,
          name: entity.name,
          current: entity.data || {},
          focus,
          depth,
          requirements: [
            '补全背景、动机、关系网、口癖/说话风格、禁忌与能力边界',
            '给出可用于写作的一句"角色/设定概括"与 3-5 个关键细节',
          ],
        },
        null,
        2,
      ),
    },
  ], entity.project_id, job.id)

  const nextData = mode === 'replace' ? expanded : { ...(entity.data || {}), ...expanded }
  // COMMENTED OUT FOR COMPARE & ADOPT: Do not update bible_entity automatically
  // await pool.query('update bible_entity set data = $2::jsonb, updated_at = now() where id = $1', [
  //   entityId,
  //   JSON.stringify(nextData),
  // ])

  const outputRef = `projects/${entity.project_id}/bible/${entityId}/expand_${job.id}.json`
  await writeText(outputRef, JSON.stringify({ expanded, merged: nextData, original: entity.data || {} }, null, 2))
  return outputRef
}

async function processGenerateNpcBatch(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const { count, archetype } = job.payload || {}

  const projectRes = await pool.query('select * from project where id = $1', [job.project_id])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Project not found')

  const result = await chatJson<{ npcs: Array<Record<string, any>> }>([
    {
      role: 'system',
      content:
        '你是小说配角生成器。只输出 JSON：{"npcs":[...]}。每个 npc 必须有唯一 name。',
    },
    {
      role: 'user',
      content: JSON.stringify(
        {
          task: 'generate_npc_batch',
          count: typeof count === 'number' ? count : 10,
          archetype: archetype || '配角与路人角色混合',
          genre: project.genre,
          styleGuide: project.style_guide,
          fields: ['name', 'role', 'age', 'appearance', 'voice', 'motivation', 'secrets', 'hooks'],
        },
        null,
        2,
      ),
    },
  ], job.project_id, job.id)

  const npcs = Array.isArray(result?.npcs) ? result.npcs : []
  for (const npc of npcs) {
    if (!npc || typeof npc.name !== 'string' || !npc.name.trim()) continue
    const id = crypto.randomUUID()
    await pool.query(
      `
      insert into bible_entity(id, project_id, type, name, data, created_at, updated_at)
      values ($1, $2, 'character', $3, $4::jsonb, now(), now())
      on conflict (project_id, type, name)
      do update set data = excluded.data, updated_at = now()
    `,
      [id, job.project_id, npc.name.trim(), JSON.stringify({ ...npc, tags: ['npc'] })],
    )
  }

  const outputRef = `projects/${job.project_id}/studio/npcs_${job.id}.json`
  await writeText(outputRef, JSON.stringify(result, null, 2))
  return outputRef
}

async function processDraftChapter(job: JobRow): Promise<string | undefined> {
  const pool = getPool()
  const projectRes = await pool.query('select * from project where id = $1', [job.project_id])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Project not found')

  const maxRes = await pool.query<{ max: number }>(
    'select coalesce(max(chapter_no), 0) as max from chapter where project_id = $1 and volume_no = 1',
    [job.project_id],
  )
  const nextChapterNo = Number(maxRes.rows[0]?.max || 0) + 1
  const chapterId = crypto.randomUUID()
  const title = `第${nextChapterNo}章`

  await pool.query(
    `
    insert into chapter(id, project_id, volume_no, chapter_no, title, status, created_at, updated_at)
    values ($1, $2, 1, $3, $4, 'draft', now(), now())
  `,
    [chapterId, job.project_id, nextChapterNo, title],
  )

  const content = await chatText([
    {
      role: 'system',
      content:
        '你是长篇连载小说写作引擎。输出 Markdown 正文，不要输出解释。不要出现"作为AI"之类措辞。中文输出。',
    },
    {
      role: 'user',
      content: JSON.stringify(
        {
          task: 'draft_chapter',
          project: {
            title: project.title,
            genre: project.genre,
            styleGuide: project.style_guide,
          },
          chapter: {
            volumeNo: 1,
            chapterNo: nextChapterNo,
            title,
          },
          requirements: [
            '至少包含 3 个场景段落，有明确的推进与结尾钩子',
            '避免过度总结，尽量用动作与对话推进',
            '中文输出',
          ],
        },
        null,
        2,
      ),
    },
  ], job.project_id, job.id)

  const versionId = crypto.randomUUID()
  const contentRef = `projects/${job.project_id}/chapters/${chapterId}/v1.md`
  const fullContent = `# ${title}\n\n${content.trim()}\n`
  await writeText(contentRef, fullContent)
  const wordCount = fullContent ? fullContent.replace(/\s/g, '').length : 0

  await pool.query(
    `
    insert into chapter_version(id, chapter_id, version_no, source, content_ref, word_count, created_at)
    values ($1, $2, 1, 'draft', $3, $4, now())
  `,
    [versionId, chapterId, contentRef, wordCount],
  )

  await pool.query(
    `
    update chapter
    set status = 'published', published_version_id = $2, word_count = $3, updated_at = now()
    where id = $1
  `,
    [chapterId, versionId, wordCount],
  )

  const outputRef = `projects/${job.project_id}/chapters/${chapterId}/publish_${job.id}.json`
  await writeText(outputRef, JSON.stringify({ chapterId, versionId, title }, null, 2))
  return outputRef
}
