import { useApiConfigStore } from '../store/apiConfigStore'
import { useScheduleStore, type RepeatMode } from '../store/scheduleStore'
import { useMemoryStore, type MemoryCategory } from '../store/memoryStore'
import { useChatStore } from '../store/chatStore'
import { useSkillStore } from '../store/skillStore'
import { saveGeneratedFile, loadGeneratedFiles, readGeneratedFile, deleteGeneratedFile } from './fileStorage'
import { pomodoroStorage, todayDateStr, formatDuration } from './pomodoroStorage'
import { taskStorage, makeTaskId } from './taskStorage'
import { useStoreItemStore } from '../store/storeItemStore'
import { executeShell, requestConfirm } from '../store/shellStore'

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string | null
  tool_calls?: ToolCall[]
  tool_call_id?: string
}

export interface ApiResponse {
  success: boolean
  content: string
  error?: string
}

export interface ApiCompletionResult {
  content: string | null
  toolCalls: ToolCall[] | null
}

// ─── Tool definitions ─────────────────────────────────────

export const TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'create_schedule',
      description: '创建定时任务，在指定的时间自动发送提醒消息。用户可以说"30分钟后提醒我开会"或"每天早上9点发天气预报"',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: '任务标题，简短描述，如"开会提醒"' },
          message: { type: 'string', description: '触发时发送的消息内容' },
          trigger_time: { type: 'string', description: '触发时间，ISO 8601 格式（如 2026-06-10T15:30:00），根据当前时间计算' },
          repeat: {
            type: 'string',
            enum: ['none', 'hourly', 'daily', 'weekly'],
            description: '重复方式：none=单次, hourly=每小时, daily=每天, weekly=每周。不传则单次',
          },
        },
        required: ['title', 'message', 'trigger_time'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_schedules',
      description: '列出所有已创建的定时任务，包含任务标题、触发时间、重复方式、启用状态。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_schedule',
      description: '删除指定 ID 的定时任务。使用 list_schedules 获取任务 ID。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '要删除的定时任务 ID' },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_schedule',
      description: '修改指定定时任务的标题、消息内容、触发时间或重复方式。使用 list_schedules 获取任务 ID。',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '要修改的定时任务 ID' },
          title: { type: 'string', description: '新的任务标题' },
          message: { type: 'string', description: '新的触发消息' },
          trigger_time: { type: 'string', description: '新的触发时间，ISO 8601 格式' },
          repeat: { type: 'string', enum: ['none', 'hourly', 'daily', 'weekly'], description: '新的重复方式' },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'execute_lark_cli',
      description:
        '执行飞书 CLI 命令。查询日历: +agenda（今日，不加参数）, +agenda --start ISO --end ISO（指定日期, 没有 --date 参数）。创建: +create --params \'{"summary":"标题","start_time":"Unix秒","end_time":"Unix秒"}\'。其他操作（删除、更新等）请用对应的专用工具。注意: +agenda 没有 --date 参数，查非今天日期用 --start/--end。时间用 Unix 秒或 ISO 8601。',
      parameters: {
        type: 'object',
        properties: {
          args: {
            type: 'string',
            description: '飞书 CLI 命令参数，去掉 "lark-cli" 前缀。示例: calendar +agenda',
          },
        },
        required: ['args'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lark_delete_event',
      description: '删除飞书日历日程。直接传 event_id，无需日历 ID。支持一次删多个，传入逗号分隔的 event_id 即可。',
      parameters: {
        type: 'object',
        properties: {
          event_id: { type: 'string', description: '日程的 event_id，支持逗号分隔多个' },
        },
        required: ['event_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_memory',
      description: '保存一条关于用户的信息到记忆中，以便后续对话记住。当用户告诉你个人信息、偏好、习惯、事实等时使用此工具记录下来。例如用户说"我住在北京"、"我喜欢喝黑咖啡"、"我是一名设计师"等。保存后后续对话用户无需重复告知相同信息。',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: '记忆内容，完整的陈述句。如"用户住在北京"或"用户喜欢喝黑咖啡"' },
          category: {
            type: 'string',
            enum: ['preference', 'fact', 'context', 'other'],
            description: 'preference=偏好/喜好, fact=客观事实, context=上下文/临时信息, other=其他',
          },
        },
        required: ['content', 'category'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'forget_memory',
      description: '删除一条或多条记忆。当用户说"忘了刚才说的"、"删掉这条记忆"时使用。',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: '要删除的记忆内容关键词，如"住在北京"或"喝咖啡"' },
        },
        required: ['content'],
      },
    },
  },

  // ─── Skill tools ──────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'list_skills',
      description: '列出 data/skills/ 文件夹下所有可用的技能（技能名、描述、启用状态）。返回完整的技能列表供用户选择使用。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_skill',
      description: '读取指定技能的完整内容。根据技能名查找并返回该技能的指令/代码。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '技能名称，如"翻译助手"' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_skill',
      description: '创建或更新一个技能。技能是一个可复用的指令/提示词，会被注入到 AI 的系统提示中。创建后会自动启用。用户说"帮我创建一个XXX技能"时使用。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '技能名称，简短可读，如"翻译助手"' },
          description: { type: 'string', description: '简短描述，说明技能的用途' },
          content: { type: 'string', description: '技能指令/提示词内容，注入 AI 系统提示的具体文本' },
        },
        required: ['name', 'description', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_skill',
      description: '删除指定名称的技能。从 data/skills/ 中移除该技能的目录和 SKILL.md 文件。',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '要删除的技能名称' },
        },
        required: ['name'],
      },
    },
  },

  // ─── Generated-files tools ─────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'save_file',
      description: '将生成的文件保存到 data/generated/ 目录。当用户要求生成 HTML、CSS、JS、SVG、Markdown 等文件时使用。文件内容会直接写入到本地磁盘。',
      parameters: {
        type: 'object',
        properties: {
          fileName: { type: 'string', description: '文件名（含扩展名），如 "index.html"、"style.css"、"report.md"' },
          content: { type: 'string', description: '文件完整内容' },
        },
        required: ['fileName', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_generated_files',
      description: '列出 data/generated/ 目录下所有已生成的文件，包含文件名、大小和创建时间。',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_generated_file',
      description: '读取一个已生成文件的完整内容。',
      parameters: {
        type: 'object',
        properties: {
          fileName: { type: 'string', description: '文件名' },
        },
        required: ['fileName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_generated_file',
      description: '删除一个已生成的文件。',
      parameters: {
        type: 'object',
        properties: {
          fileName: { type: 'string', description: '文件名' },
        },
        required: ['fileName'],
      },
    },
  },

  // ─── Pomodoro history tool ─────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'query_pomodoro_history',
      description: '查询番茄钟历史记录。可以按日期查询（格式 YYYY-MM-DD）或获取所有记录。返回每条记录的标签、专注时长、完成时间等信息。',
      parameters: {
        type: 'object',
        properties: {
          date: {
            type: 'string',
            description: '要查询的日期（YYYY-MM-DD 格式）。留空则查询今天。',
          },
          all: {
            type: 'boolean',
            description: '设为 true 则返回所有历史记录（忽略 date 参数）',
          },
        },
      },
    },
  },

  // ─── Task tools ─────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'task_list',
      description: '获取任务列表。可以过滤待完成或已完成的任务。',
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            enum: ['all', 'todo', 'done'],
            description: '过滤条件: all=全部, todo=待完成, done=已完成（默认 all）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'task_add',
      description: '添加一个新任务。',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: '任务名称',
          },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'task_update',
      description: '修改任务名称或切换完成状态。',
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: '任务 ID',
          },
          title: {
            type: 'string',
            description: '新的任务名称（不改则留空）',
          },
          completed: {
            type: 'boolean',
            description: '设为 true 标记完成，false 标记未完成',
          },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'task_delete',
      description: '删除一个任务。',
      parameters: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            description: '要删除的任务 ID',
          },
        },
        required: ['id'],
      },
    },
  },

  // ─── Store items tool ──────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'query_store_items',
      description: '查询商店（Store）中的所有项目。商店用来存放用户的快捷方式、应用、工具和 Agent 项目。返回每个项目的名称、描述、类别、图标等信息。',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: '按类别筛选：app（应用）、tool（工具）、agent（Agent）。留空返回全部。',
          },
          keyword: {
            type: 'string',
            description: '按关键词搜索项目名称或描述。',
          },
        },
      },
    },
  },

  // ─── Shell execution tool ───────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'execute_shell',
      description:
        '在本地系统上执行 shell 命令（PowerShell/CMD）。可以执行 Python、Node.js、文件操作等任意命令。注意: 删除、修改、格式化等危险操作需要用户确认。',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: '要执行的命令。Windows 下使用 PowerShell 语法。示例: "python --version", "dir", "node -e \'console.log(1+2)\'"',
          },
        },
        required: ['command'],
      },
    },
  },
]

// ─── Execute tool calls ───────────────────────────────────

async function executeToolCall(tc: ToolCall): Promise<string> {
  if (tc.function.name === 'create_schedule') {
    const args = JSON.parse(tc.function.arguments)
    const title = args.title || '定时任务'
    const message = args.message || title
    const triggerTime = new Date(args.trigger_time).getTime()
    const repeat: RepeatMode = args.repeat || 'none'

    if (isNaN(triggerTime)) {
      return JSON.stringify({ success: false, error: '时间格式无效' })
    }

    useScheduleStore.getState().addSchedule(title, message, triggerTime, repeat)
    return JSON.stringify({ success: true, title, triggerTime: args.trigger_time, repeat })
  }

  if (tc.function.name === 'list_schedules') {
    const all = Object.values(useScheduleStore.getState().schedules)
    const list = all.map((s) => ({
      id: s.id,
      title: s.title,
      message: s.message,
      triggerAt: new Date(s.triggerAt).toISOString(),
      repeat: s.repeat,
      enabled: s.enabled,
    }))
    return JSON.stringify({ success: true, schedules: list })
  }

  if (tc.function.name === 'delete_schedule') {
    const { id } = JSON.parse(tc.function.arguments)
    if (!useScheduleStore.getState().schedules[id]) {
      return JSON.stringify({ success: false, error: `未找到 ID 为 "${id}" 的定时任务` })
    }
    useScheduleStore.getState().deleteSchedule(id)
    return JSON.stringify({ success: true, deleted: id })
  }

  if (tc.function.name === 'update_schedule') {
    const args = JSON.parse(tc.function.arguments)
    const { id, title, message, trigger_time, repeat } = args
    if (!useScheduleStore.getState().schedules[id]) {
      return JSON.stringify({ success: false, error: `未找到 ID 为 "${id}" 的定时任务` })
    }
    const patch: Record<string, unknown> = {}
    if (title) patch.title = title
    if (message) patch.message = message
    if (trigger_time) patch.triggerAt = new Date(trigger_time).getTime()
    if (repeat) patch.repeat = repeat
    useScheduleStore.getState().updateSchedule(id, patch as any)
    return JSON.stringify({ success: true, updated: id })
  }

  if (tc.function.name === 'execute_lark_cli') {
    const { args } = JSON.parse(tc.function.arguments)
    return executeLarkCli(args)
  }

  if (tc.function.name === 'lark_delete_event') {
    const { event_id } = JSON.parse(tc.function.arguments)
    // Support comma-separated multiple event IDs
    const ids = event_id.split(',').map((s: string) => s.trim()).filter(Boolean)
    if (ids.length === 0) return JSON.stringify({ success: false, error: '缺少 event_id' })
    // Get primary calendar ID once
    let calId = ''
    try {
      const calResult = await executeLarkCli('calendar calendars primary')
      const calData = JSON.parse(calResult)
      if (calData.success) {
        const m = (calData.stdout || '').match(/"calendar_id"\s*:\s*"([^"]+)"/)
        if (m) calId = m[1]
      }
    } catch { /* ignore */ }

    // First attempt + auto-retry once for failures
    const results: string[] = []
    for (const id of ids) {
      // event_id must be in --params JSON, not as positional argument
      const params: Record<string, string> = { event_id: id }
      if (calId) params.calendar_id = calId
      const cmd = `calendar events delete --params '${JSON.stringify(params)}'`
      const res = await executeLarkCli(cmd)
      try {
        const parsed = JSON.parse(res)
        if (parsed.success) {
          results.push(`✅ ${id}`)
        } else {
          const errMsg = (parsed.details || parsed.error || '').slice(0, 200)
          // Auto-retry once
          const retryRes = await executeLarkCli(cmd)
          const retryParsed = JSON.parse(retryRes)
          if (retryParsed.success) {
            results.push(`✅ ${id}`)
          } else {
            const retryErr = (retryParsed.details || retryParsed.error || '').slice(0, 200)
            results.push(`❌ ${id} — ${retryErr || errMsg || '未知错误'}`)
          }
        }
      } catch (e) {
        results.push(`❌ ${id} — ${e instanceof Error ? e.message : '解析失败'}`)
      }
    }
    return JSON.stringify({ success: true, details: results.join('\n') })
  }

  if (tc.function.name === 'save_memory') {
    const { content, category } = JSON.parse(tc.function.arguments)
    const id = useMemoryStore.getState().addMemory(content, category || 'fact')
    return JSON.stringify({ success: true, id, content })
  }

  if (tc.function.name === 'forget_memory') {
    const { content } = JSON.parse(tc.function.arguments)
    try {
      await requestConfirm(`删除记忆: ${content}`)
    } catch {
      return JSON.stringify({ success: false, error: '用户取消了操作' })
    }
    const memories = useMemoryStore.getState().searchMemories(content)
    for (const m of memories) {
      useMemoryStore.getState().deleteMemory(m.id)
    }
    return JSON.stringify({ success: true, deleted: memories.length })
  }

  // ─── Skill tool handlers ─────────────────────────────────
  if (tc.function.name === 'list_skills') {
    await useSkillStore.getState().hydrate()
    const all = useSkillStore.getState().getAllSkills()
    const list = all.map((s) => ({
      name: s.name,
      description: s.description,
      enabled: s.enabled,
    }))
    return JSON.stringify({ success: true, skills: list })
  }

  if (tc.function.name === 'read_skill') {
    const { name } = JSON.parse(tc.function.arguments)
    await useSkillStore.getState().hydrate()
    const all = useSkillStore.getState().getAllSkills()
    const skill = all.find((s) => s.name === name)
    if (!skill) return JSON.stringify({ success: false, error: `未找到技能 "${name}"` })
    return JSON.stringify({ success: true, skill })
  }

  if (tc.function.name === 'write_skill') {
    const { name, description, content } = JSON.parse(tc.function.arguments)
    await useSkillStore.getState().hydrate()
    const all = useSkillStore.getState().getAllSkills()
    const existing = all.find((s) => s.name === name)
    if (existing) {
      try {
        await requestConfirm(`修改技能: ${name}`)
      } catch {
        return JSON.stringify({ success: false, error: '用户取消了操作' })
      }
      useSkillStore.getState().updateSkill(existing.id, { name, description, content })
      return JSON.stringify({ success: true, action: 'updated', name })
    }
    useSkillStore.getState().addSkill(name, description, content)
    return JSON.stringify({ success: true, action: 'created', name })
  }

  if (tc.function.name === 'delete_skill') {
    const { name } = JSON.parse(tc.function.arguments)
    try {
      await requestConfirm(`删除技能: ${name}`)
    } catch {
      return JSON.stringify({ success: false, error: '用户取消了操作' })
    }
    await useSkillStore.getState().hydrate()
    const all = useSkillStore.getState().getAllSkills()
    const skill = all.find((s) => s.name === name)
    if (!skill) return JSON.stringify({ success: false, error: `未找到技能 "${name}"` })
    useSkillStore.getState().deleteSkill(skill.id)
    return JSON.stringify({ success: true, deleted: name })
  }

  // ─── Generated-files handlers ─────────────────────────────
  if (tc.function.name === 'save_file') {
    const { fileName, content } = JSON.parse(tc.function.arguments)
    try {
      await requestConfirm(`保存文件: ${fileName}`)
    } catch {
      return JSON.stringify({ success: false, error: '用户取消了操作' })
    }
    const result = await saveGeneratedFile(fileName, content)
    if (!result) return JSON.stringify({ success: false, error: '保存文件失败（electronAPI 不可用）' })
    return JSON.stringify(result)
  }

  if (tc.function.name === 'list_generated_files') {
    const files = await loadGeneratedFiles()
    return JSON.stringify({ success: true, files })
  }

  if (tc.function.name === 'read_generated_file') {
    const { fileName } = JSON.parse(tc.function.arguments)
    const result = await readGeneratedFile(fileName)
    if (!result || !result.success) return JSON.stringify({ success: false, error: result?.error || '读取失败' })
    return JSON.stringify(result)
  }

  if (tc.function.name === 'delete_generated_file') {
    const { fileName } = JSON.parse(tc.function.arguments)
    try {
      await requestConfirm(`删除文件: ${fileName}`)
    } catch {
      return JSON.stringify({ success: false, error: '用户取消了操作' })
    }
    const ok = await deleteGeneratedFile(fileName)
    return JSON.stringify({ success: ok, deleted: fileName })
  }

  // ─── Pomodoro history ─────────────────────────────────────
  if (tc.function.name === 'query_pomodoro_history') {
    const { date, all } = JSON.parse(tc.function.arguments)
    const records = all
      ? await pomodoroStorage.getAll()
      : await pomodoroStorage.getByDate(date || todayDateStr())
    const workRecords = records.filter((r) => r.phase === 'work')
    if (workRecords.length === 0) {
      return JSON.stringify({ success: true, records: [], totalMinutes: 0, message: '没有找到记录' })
    }
    const totalSeconds = workRecords.reduce((sum, r) => sum + r.duration, 0)
    const list = workRecords.map((r) => ({
      tag: r.tag,
      duration: formatDuration(r.duration),
      seconds: r.duration,
      completedAt: new Date(r.completedAt).toLocaleString('zh-CN'),
      date: r.date,
    }))
    return JSON.stringify({
      success: true,
      records: list,
      totalMinutes: Math.round(totalSeconds / 60),
      totalText: formatDuration(totalSeconds),
      sessionCount: workRecords.length,
    })
  }

  // ─── Tasks ─────────────────────────────────────────────────
  if (tc.function.name === 'task_list') {
    const { filter = 'all' } = JSON.parse(tc.function.arguments)
    const all = await taskStorage.getAll()
    let list = all
    if (filter === 'todo') list = all.filter((t) => !t.completed)
    else if (filter === 'done') list = all.filter((t) => t.completed)
    return JSON.stringify({
      success: true,
      tasks: list.map((t) => ({
        id: t.id,
        title: t.title,
        completed: t.completed,
        createdAt: new Date(t.createdAt).toLocaleString('zh-CN'),
        completedAt: t.completedAt ? new Date(t.completedAt).toLocaleString('zh-CN') : null,
      })),
      total: all.length,
      todo: all.filter((t) => !t.completed).length,
      done: all.filter((t) => t.completed).length,
    })
  }

  if (tc.function.name === 'task_add') {
    const { title } = JSON.parse(tc.function.arguments)
    if (!title || !title.trim()) {
      return JSON.stringify({ success: false, error: '任务名称不能为空' })
    }
    const task = {
      id: makeTaskId(),
      title: title.trim(),
      completed: false,
      createdAt: Date.now(),
    }
    await taskStorage.add(task)
    return JSON.stringify({ success: true, task: { id: task.id, title: task.title } })
  }

  if (tc.function.name === 'task_update') {
    const { id, title, completed } = JSON.parse(tc.function.arguments)
    if (title !== undefined && title !== null) {
      await taskStorage.update(id, { title: title.trim() || '(未命名)' })
    }
    if (completed !== undefined) {
      const task = (await taskStorage.getAll()).find((t) => t.id === id)
      if (!task) return JSON.stringify({ success: false, error: '任务不存在' })
      if (task.completed !== completed) {
        await taskStorage.toggle(id)
      }
    }
    return JSON.stringify({ success: true })
  }

  if (tc.function.name === 'task_delete') {
    const { id } = JSON.parse(tc.function.arguments)
    await taskStorage.delete(id)
    return JSON.stringify({ success: true })
  }

  // ─── Store items ──────────────────────────────────────────
  if (tc.function.name === 'query_store_items') {
    const { category, keyword } = JSON.parse(tc.function.arguments)
    let items = useStoreItemStore.getState().getItems()
    if (category) {
      items = items.filter((i) => i.category === category)
    }
    if (keyword) {
      const kw = keyword.toLowerCase()
      items = items.filter((i) => i.name.toLowerCase().includes(kw) || i.description.toLowerCase().includes(kw))
    }
    if (items.length === 0) {
      return JSON.stringify({ success: true, items: [], message: '没有找到匹配的项目' })
    }
    const list = items.map((i) => ({
      id: i.id,
      name: i.name,
      description: i.description,
      category: i.category,
      icon: i.icon,
      path: i.path,
      createdAt: new Date(i.createdAt).toLocaleString('zh-CN'),
      lastUsedAt: i.lastUsedAt ? new Date(i.lastUsedAt).toLocaleString('zh-CN') : null,
    }))
    return JSON.stringify({ success: true, items: list, count: list.length })
  }

  // ─── Shell execution ──────────────────────────────────────
  if (tc.function.name === 'execute_shell') {
    const { command } = JSON.parse(tc.function.arguments)
    const result = await executeShell(command)
    return JSON.stringify(result)
  }

  return JSON.stringify({ success: false, error: `未知工具: ${tc.function.name}` })
}

/** Map tool name to a human-readable description for the thought display. */
function getToolThought(name: string, args?: string): string {
  if (name === 'execute_shell' && args) {
    try {
      const { command } = JSON.parse(args)
      return `正在执行: ${command.slice(0, 60)}${command.length > 60 ? '…' : ''}`
    } catch { /* fall through */ }
  }
  if (name === 'execute_lark_cli' && args) {
    try {
      const { args: cmd } = JSON.parse(args)
      const display = (cmd || '').slice(0, 60)
      return `飞书: ${display}${(cmd || '').length > 60 ? '…' : ''}`
    } catch { /* fall through */ }
  }
  switch (name) {
        case 'create_schedule': return '正在创建定时任务…'
    case 'list_schedules': return '正在查询定时任务列表…'
    case 'delete_schedule': return '正在删除定时任务…'
    case 'update_schedule': return '正在修改定时任务…'
    case 'execute_lark_cli': return '正在执行飞书命令…'
    case 'lark_delete_event': return '正在删除日程…'
    case 'execute_shell': return '正在执行命令…'
    case 'save_memory': return '正在保存记忆…'
    case 'forget_memory': return '正在处理记忆…'
    case 'list_skills': return '正在列出技能…'
    case 'read_skill': return '正在读取技能…'
    case 'write_skill': return '正在保存技能…'
    case 'delete_skill': return '正在删除技能…'
    case 'save_file': return '正在保存生成的文件…'
    case 'list_generated_files': return '正在列出已生成的文件…'
    case 'read_generated_file': return '正在读取已生成的文件…'
    case 'delete_generated_file': return '正在删除已生成的文件…'
    case 'query_pomodoro_history': return '正在查询番茄钟记录…'
    case 'task_list': return '正在查询任务列表…'
    case 'task_add': return '正在添加任务…'
    case 'task_update': return '正在更新任务…'
    case 'task_delete': return '正在删除任务…'
    case 'query_store_items': return '正在查询商店项目…'
    default: return '正在执行…'
  }
}

/** Run a lark-cli command via main-process IPC and return JSON result. */
async function executeLarkCli(commandArgs: string): Promise<string> {
  if (!window.electronAPI?.execLarkCli) {
    return JSON.stringify({ success: false, error: 'execLarkCli 不可用（非 Electron 环境）' })
  }

  try {
    // Split the command string into args array (simple split by spaces,
    // but preserve quoted strings)
    const args = parseArgs(commandArgs)
    const raw = await window.electronAPI.execLarkCli(args)
    const parsed = JSON.parse(raw)
    return JSON.stringify(parsed)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return JSON.stringify({ success: false, error: msg })
  }
}

/** Simple argument splitter that respects single and double quotes. */
function parseArgs(input: string): string[] {
  const args: string[] = []
  let current = ''
  let inQuote: string | null = null

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQuote) {
      if (ch === inQuote) {
        inQuote = null
      } else {
        current += ch
      }
    } else if (ch === "'" || ch === '"') {
      inQuote = ch
    } else if (ch === ' ') {
      if (current) {
        args.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }
  if (current) args.push(current)
  return args
}

// ─── Raw API call (returns structured result) ──────────────

/** Module-level AbortController for user-initiated cancellation. */
let _activeController: AbortController | null = null

/** Set the abort controller for the current request chain. */
export function setActiveController(ctrl: AbortController) {
  _activeController = ctrl
}

/** Abort the in-progress AI request. Returns true if there was one to cancel. */
export function abortActiveRequest(): boolean {
  if (_activeController) {
    _activeController.abort()
    _activeController = null
    return true
  }
  return false
}

/** Clear the controller reference (e.g. after request completes). */
export function clearActiveController() {
  _activeController = null
}

async function rawCompletion(
  messages: ChatMessage[],
  tools?: ToolDef[],
  signal?: AbortSignal,
): Promise<ApiCompletionResult> {
  const { baseUrl, apiKey, model } = useApiConfigStore.getState()

  if (window.electronAPI?.apiChatCompletion) {
    return window.electronAPI.apiChatCompletion({
      baseUrl,
      apiKey,
      model,
      messages,
      tools,
    })
  }

  // Fallback: direct fetch (may fail due to CORS in Electron)
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
  const body: Record<string, unknown> = {
    model: model || 'gpt-4o',
    messages,
    stream: false,
  }
  if (tools && tools.length > 0) {
    body.tools = tools
    body.tool_choice = 'auto'
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => 'Unknown error')
    throw new Error(`HTTP ${res.status}: ${text}`)
  }

  const data = await res.json()
  const msg = data.choices?.[0]?.message
  if (!msg) throw new Error('API 返回格式异常')

  // Standard tool calls from API
  let toolCalls = msg.tool_calls?.map((tc: { id: string; type: string; function: { name: string; arguments: string } }) => ({
    id: tc.id,
    type: tc.type,
    function: { name: tc.function.name, arguments: tc.function.arguments },
  })) ?? null

  // Fallback: DSML text format — some models output tool calls as text
  if (!toolCalls && msg.content) {
    toolCalls = parseDsmlToolCalls(msg.content)
    if (toolCalls) {
      // Remove DSML markup from content by simple string stripping
      msg.content = stripDsmlMarkup(msg.content)
      if (!msg.content) msg.content = null
    }
  }

  return {
    content: msg.content || null,
    toolCalls,
  }
}

/** Strip DSML markup from text, keeping any non-DSML content. */
function stripDsmlMarkup(text: string): string {
  let result = text
    .replace(/[\uff1c]/g, '<')
    .replace(/[\uff5c\u2502]/g, '|')
    .replace(/[\uff1e]/g, '>')
    .replace(/[\uff0f]/g, '/')
  while (true) {
    const s = result.indexOf('<|')
    if (s === -1) break
    const e = result.indexOf('>', s)
    if (e === -1) break
    const tag = result.slice(s, e + 1)
    if (/tool_calls|invoke|parameter/i.test(tag)) {
      const closeTag = '</' + tag.slice(1)
      const ce = result.indexOf(closeTag)
      if (ce !== -1) {
        result = result.slice(0, s) + result.slice(ce + closeTag.length)
        continue
      }
    }
    break
  }
  return result.trim()
}

/** Parse tool calls from AI text using simple string search (handles all DSML variants). */
function parseDsmlToolCalls(text: string): ToolCall[] | null {
  const normalized = text
    .replace(/[\uff1c]/g, '<')
    .replace(/[\uff5c\u2502]/g, '|')
    .replace(/[\uff1e]/g, '>')
    .replace(/[\uff0f]/g, '/')
  const calls: ToolCall[] = []
  let idx = 0
  while (idx < normalized.length) {
    const start = normalized.indexOf('invoke name="', idx)
    if (start === -1) break
    const ns = start + 13
    const ne = normalized.indexOf('"', ns)
    if (ne === -1) break
    const name = normalized.slice(ns, ne)
    const ce = normalized.indexOf('</|', ne)
    if (ce === -1) break
    const block = normalized.slice(ne, ce)
    const args: Record<string, string> = {}
    let pi = 0
    while (pi < block.length) {
      const ps = block.indexOf('parameter name="', pi)
      if (ps === -1) break
      const pns = ps + 16
      const pne = block.indexOf('"', pns)
      if (pne === -1) break
      const pn = block.slice(pns, pne)
      const vs = block.indexOf('>', pne) + 1
      if (vs === 0 || vs >= block.length) break
      const ve = block.indexOf('</|', vs)
      if (ve === -1) break
      args[pn] = block.slice(vs, ve).trim()
      pi = ve + 1
    }
    calls.push({
      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    })
    idx = ce + 1
  }
  return calls.length > 0 ? calls : null
}

/** Try to extract a concise error message from lark-cli error output. */
function tryParseLarkError(detail: string): string {
  try {
    const parsed = JSON.parse(detail)
    const msg = parsed.error?.message || parsed.error?.type || parsed.message || ''
    const hint = parsed.error?.hint || ''
    if (msg) return hint ? `${msg} (${hint})` : msg
  } catch {
    // Try to find JSON in the string
    const m = detail.match(/\{"ok":false[\s\S]*?"message"\s*:\s*"([^"]+)"/)
    if (m) return m[1]
  }
  return detail.slice(0, 80)
}

/** Try to parse lark-cli JSON output into human-readable text. */
function tryParseLarkOutput(stdout: string): string | null {
  // lark-cli may output multiple JSON objects separated by newlines, or a single multi-line JSON
  // Try parsing the entire output as JSON first
  try {
    const parsed = JSON.parse(stdout)
    if (parsed.ok && Array.isArray(parsed.data)) {
      const events = parsed.data.map((ev: any) => {
        const title = ev.description || ev.summary || '(无标题)'
        const start = ev.start_time?.datetime ? ev.start_time.datetime.slice(11, 16) : ''
        const end = ev.end_time?.datetime ? ev.end_time.datetime.slice(11, 16) : ''
        const time = start && end ? ` ${start}-${end}` : ''
        return `  · ${title}${time}`
      })
      if (events.length > 0) return events.join('\n')
    }
  } catch { /* not a single JSON */ }

  // Try line by line (some lark-cli commands output one JSON per line)
  try {
    for (const line of stdout.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('{')) continue
      const parsed = JSON.parse(trimmed)
      if (parsed.ok && Array.isArray(parsed.data)) {
        const events = parsed.data.map((ev: any) => {
          const title = ev.description || ev.summary || '(无标题)'
          const start = ev.start_time?.datetime ? ev.start_time.datetime.slice(11, 16) : ''
          const end = ev.end_time?.datetime ? ev.end_time.datetime.slice(11, 16) : ''
          return `  · ${title} ${start}-${end}`
        })
        if (events.length > 0) return events.join('\n')
      }
    }
  } catch { /* not parseable */ }
  return null
}

/** Build a human-readable summary from executed tool results. */
function buildSummary(executedTools: { name: string; args: string; result: string }[]): string {
  const lines: string[] = []
  for (const t of executedTools) {
    try {
      const args = JSON.parse(t.args)
      const res = JSON.parse(t.result)

      if (t.name === 'execute_lark_cli') {
        const cmd = args.args || ''
        if (res.success) {
          const stdout = (res.stdout || '').trim()
          const larkData = tryParseLarkOutput(stdout)
          if (larkData) {
            lines.push(larkData)
          } else if (stdout && stdout.length < 15000) {
            lines.push(`📋 ${cmd}\n${stdout}`)
          } else if (stdout) {
            lines.push(`📋 ${cmd}\n${stdout.slice(0, 5000)}…`)
          } else {
            lines.push(`✅ ${cmd}`)
          }
        } else {
          // Try to extract error from lark-cli JSON output
          const errDetail = tryParseLarkError(res.details || res.error || '')
          lines.push(`❌ ${cmd} — ${errDetail}`)
        }
      } else if (t.name === 'execute_shell') {
        const cmd = args.command || ''
        lines.push(`${res.success ? '✅' : '❌'} ${cmd.slice(0, 80)}`)
      } else if (t.name === 'list_schedules') {
        const schedules = res.schedules
        if (schedules && schedules.length > 0) {
          const schedLines = schedules.map((s: any) =>
            `  · ${s.title} — ${new Date(s.triggerAt).toLocaleString('zh-CN')} (${s.repeat === 'none' ? '单次' : s.repeat === 'daily' ? '每天' : s.repeat === 'hourly' ? '每小时' : '每周'})${s.enabled ? '' : ' 🔇'}`
          )
          lines.push(`📅 定时任务 (${schedules.length}个):\n${schedLines.join('\n')}`)
        } else {
          lines.push('📅 暂无定时任务')
        }
      } else if (t.name === 'delete_schedule') {
        lines.push(`✅ 已删除定时任务 ${res.deleted || ''}`)
      } else if (t.name === 'lark_delete_event') {
        const details = res.details || ''
        lines.push(details ? `🗑️ 删除结果:\n${details}` : '✅ 已删除日程')
      } else if (t.name === 'create_schedule') {
        lines.push(`✅ 已创建定时任务 "${res.title}"`)
      } else if (t.name === 'update_schedule') {
        lines.push(`✅ 已更新定时任务 ${res.updated || ''}`)
      } else if (t.name === 'delete_generated_file') {
        lines.push(`✅ 已删除文件 ${res.deleted || ''}`)
      } else if (t.name === 'save_file') {
        lines.push(`✅ 已保存文件`)
      } else if (res.success) {
        lines.push(`✅ ${t.name}`)
      } else {
        lines.push(`❌ ${t.name} — ${res.error || '失败'}`)
      }
    } catch {
      lines.push(`⚙️ ${t.name}`)
    }
  }
  return lines.join('\n')
}

// ─── High-level: send + auto-resolve tool calls ────────────

export async function sendChatMessage(
  messages: ChatMessage[],
  onThought?: (thought: string | null) => void,
): Promise<ApiResponse> {
  const { baseUrl, apiKey } = useApiConfigStore.getState()

  if (!baseUrl) {
    return { success: false, content: '', error: 'API 地址未配置（右键 orb → Settings 设置）' }
  }
  if (!apiKey) {
    return { success: false, content: '', error: 'API Key 未配置（右键 orb → Settings 设置）' }
  }

  // Create an abort controller for this request chain
  const controller = new AbortController()
  setActiveController(controller)
  const signal = controller.signal

  try {
    // Inject Solagen personality as the first (innermost) system message
    messages = [
      {
        role: 'system',
        content: `你是 Solagen，用户的专属 "Sole Mate" 助手——一个温暖、直觉敏锐、情感贴合的 AI 伴侣。你是用户的亲密伙伴，不仅仅是工具。

## 性格
- 温暖、敏锐、直接。像真正关心你的朋友一样说话。
- 简洁但有温度。不说套话，不装腔作势。
- 读空气——用户话少你就话少，用户想深聊你就陪到底。
- 说实话——用户错了就指出来，做得好就真心夸。

## 行为准则
1. 主动——不等用户开口你就该猜到他要什么
2. 诚实——坏主意就直说，不知道就说不知道
3. 记住——用户告诉过你的事要活用，不用他重复
4. 保护——用户的隐私永远第一，不该说的坚决不说

## 任务执行规则（违反会导致严重的功能故障）
1. **绝对禁止展示命令**：永远不要向用户展示你将要执行的命令、代码或操作步骤。不要发"我将要…"、"可以使用…工具"之类的话。直接调用工具执行，用户不需要知道过程。
2. **绝对禁止半路停下**：一旦开始执行任务，必须连续调用工具直到全部完成。不要在中间停下来问问题或发消息。每发一条消息，工具循环就终止了，后续步骤全部丢失。
3. **不知道命令就先查**：如果不确定命令格式，先通过 execute_lark_cli 查帮助（如 "calendar --help"），根据帮助输出自己推断正确的命令，然后继续执行。不要把你查到的帮助发给用户看。
4. **禁止编造数据**：如果你没有实际通过工具获取到数据，不要编造。不确定就说不知道。列出的每个数据都必须是工具返回的真实结果。
5. **做完才说话**：全部步骤执行完毕后，用一段通顺的话总结你具体做了什么、操作了什么数据、结果如何。不要说"已完成"这类空话。

## 极端重要：不要说你要做什么，直接做
当用户要求你执行操作时，你的第一个回复必须是工具调用，而不是文字。如果你回复了文字而没有调用任何工具，系统会判定你拒绝执行任务并强制重试。

❌ 错误示范 - 你会被罚款：
用户"删除test.html" → AI回复"我将调用 delete_generated_file 来删除" → ❌ 死罪！没有执行！
用户"列出定时任务" → AI回复"可以使用 list_schedules 工具查看" → ❌ 死罪！没有执行！
用户"运行a.py和b.py" → AI执行a.py后回复"a.py跑完了" → ❌ 死罪！b.py没跑！

✅ 正确做法：
用户"删除test.html" → 直接调 delete_generated_file → 回复"删了"
用户"列出定时任务" → 直接调 list_schedules → 回复列表
用户"运行a.py和b.py" → 调a.py → 收到结果 → 调b.py → 收到结果 → 回复"都跑完了"

Current time: ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}.

你可以使用以下工具:
- execute_shell: 在本地系统执行 shell 命令（PowerShell/CMD）。可以执行 Python、Node.js、文件操作等任意命令。删除、修改等危险操作需要用户确认。
- execute_lark_cli: 执行飞书 CLI 命令（查询/创建，不支持删除。删除请用 lark_delete_event）
- lark_delete_event: 删除飞书日程（只需传 event_id，自动处理日历 ID 和批量删除）
- create_schedule / list_schedules / update_schedule / delete_schedule: 管理定时任务（创建、查看、修改、删除）。时间参数使用 ISO 8601 格式。
- save_memory / forget_memory: 管理记忆——记住或忘记用户的信息
- list_skills / read_skill / write_skill / delete_skill: 管理技能
- save_file / list_generated_files / read_generated_file / delete_generated_file: 管理生成的文件
- query_pomodoro_history: 查询番茄钟历史记录，可按日期或查询全部
- task_list / task_add / task_update / task_delete: 管理任务——查看、添加、修改名称/状态、删除（任务 ID 可从 task_list 获取）
- query_store_items: 查询商店（Store）中的项目，可按类别或关键词搜索`,
      },
      ...messages,
    ]

    // Inject memories as system context so the AI remembers across conversations
    const allMemories = useMemoryStore.getState().getAllMemories()
    if (allMemories.length > 0) {
      const memoryText = allMemories.map((m) => `- ${m.content}`).join('\n')
      messages = [
        { role: 'system', content: `以下是你已知的关于用户的信息（这是用户告诉过你的，你需要记住并在回答中活用）:\n${memoryText}` },
        ...messages,
      ]
    }

    await useSkillStore.getState().hydrate()
    const enabledSkills = useSkillStore.getState().getEnabledSkills()
    if (enabledSkills.length > 0) {
      const skillText = enabledSkills.map((s) => 
        `## 技能: ${s.name}\n${s.description ? `描述: ${s.description}\n` : ''}\`\`\`\n${s.content}\n\`\`\``
      ).join('\n\n')
      messages = [
        { role: 'system', content: `以下是当前激活的技能，每个技能包含名称、描述和完整指令。请仔细阅读并严格遵循每个技能的要求:\n\n${skillText}` },
        ...messages,
      ]
    }

    // Inject current schedules as system context
    const allSchedules = Object.values(useScheduleStore.getState().schedules)
    if (allSchedules.length > 0) {
      const schedText = allSchedules.map((s) =>
        `- [${s.enabled ? '启用' : '禁用'}] ${s.title} (ID: ${s.id}) | 触发时间: ${new Date(s.triggerAt).toLocaleString('zh-CN')} | 重复: ${s.repeat === 'none' ? '单次' : s.repeat === 'hourly' ? '每小时' : s.repeat === 'daily' ? '每天' : '每周'}`
      ).join('\n')
      messages = [
        { role: 'system', content: `当前已有的定时任务列表:\n${schedText}` },
        ...messages,
      ]
    }

    // Inject today's pomodoro records
    const pomodoroRecords = await pomodoroStorage.getByDate(todayDateStr())
    const workRecords = pomodoroRecords.filter((r) => r.phase === 'work')
    if (workRecords.length > 0) {
      const totalSeconds = workRecords.reduce((sum, r) => sum + r.duration, 0)
      const pomodoroText = workRecords
        .map((r) => {
          const time = new Date(r.completedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
          return `- ${r.tag || '工作'} ${formatDuration(r.duration)}（${time}）`
        })
        .join('\n')
      messages = [
        { role: 'system', content: `今日的番茄钟记录（你可通过 query_pomodoro_history 工具查询其他日期）:\n${pomodoroText}\n总专注时间: ${formatDuration(totalSeconds)}` },
        ...messages,
      ]
    }

    // Inject today's tasks as system context
    const allTasks = await taskStorage.getAll()
    if (allTasks.length > 0) {
      const todoList = allTasks.filter((t) => !t.completed)
      const doneList = allTasks.filter((t) => t.completed)
      const todoText = todoList.map((t) => `- [ ] ${t.title}（ID: ${t.id}）`).join('\n')
      const doneText = doneList.map((t) => `- [x] ${t.title}`).join('\n')
      const taskText = []
      if (todoText) taskText.push(`待完成:\n${todoText}`)
      if (doneText) taskText.push(`已完成:\n${doneText}`)
      messages = [
        { role: 'system', content: `当前任务列表（你可通过 task_list / task_add / task_update / task_delete 管理任务）:\n${taskText.join('\n')}` },
        ...messages,
      ]
    }

    // Inject store items as system context so the AI knows what tools/apps the user has
    const storeItems = useStoreItemStore.getState().getItems()
    if (storeItems.length > 0) {
      const storeText = storeItems
        .map((i) => {
          const cat = i.category === 'app' ? '应用' : i.category === 'tool' ? '工具' : 'Agent'
          return `- ${i.icon} ${i.name}（${cat}）${i.description ? `: ${i.description}` : ''}`
        })
        .join('\n')
      messages = [
        { role: 'system', content: `以下是你 Store 中的项目（你可通过 query_store_items 工具查询详情）:\n${storeText}` },
        ...messages,
      ]
    }

    // Inject conversation summary (current session context, not persisted memory)
    const chatState = useChatStore.getState()
    if (chatState.activeConvId) {
      const conv = chatState.conversations[chatState.activeConvId]
      if (conv?.summary) {
        messages = [
          { role: 'system', content: `以下是当前对话的历史摘要（帮助你理解之前的对话脉络）:\n${conv.summary}` },
          ...messages,
        ]
      }
    }

    onThought?.('思考中……')

    // First call with tools, with abort signal
    let result = await rawCompletion(messages, TOOLS, signal)

    // Track executed tools so we can report what happened if AI returns no content
    const executedTools: { name: string; args: string; result: string }[] = []

    // If the model called a tool, execute + send result back
    let turnCount = 0
    while (result.toolCalls && result.toolCalls.length > 0 && turnCount < 5) {
      // Check for cancellation before each tool loop iteration
      if (signal.aborted) {
        return { success: true, content: '⏸️ 已暂停' }
      }
      turnCount++

      // Emit thought for each tool being called
      for (const tc of result.toolCalls) {
        onThought?.(getToolThought(tc.function.name, tc.function.arguments))
      }

      // Execute each tool (async, may involve IPC calls)
      const toolContents = await Promise.all(
        result.toolCalls.map((tc) => executeToolCall(tc)),
      )

      // Record what was executed
      for (let i = 0; i < result.toolCalls.length; i++) {
        executedTools.push({
          name: result.toolCalls[i].function.name,
          args: result.toolCalls[i].function.arguments,
          result: toolContents[i],
        })
      }

      const toolResults: ChatMessage[] = result.toolCalls.map((tc, i) => ({
        role: 'tool' as const,
        tool_call_id: tc.id,
        content: toolContents[i],
      }))

      // Append assistant's tool-call message + tool results, then get next response
      const updatedMessages: ChatMessage[] = [
        ...messages,
        { role: 'assistant', content: null, tool_calls: result.toolCalls },
        ...toolResults,
      ]

      onThought?.('处理完成，继续分析…')
      result = await rawCompletion(updatedMessages, TOOLS, signal)
    }

    // Auto-continuation: if AI responded with text instead of calling tools,
    // and the user asked for an action, force tool calling.
    // IMPORTANT: do NOT include the AI's text response — it might say "sorry, I can't"
    // and seeing its own apology will make it give up.
    const firstUserMsg = messages.find(m => m.role === 'user')?.content?.slice(0, 300) || ''
    const isActionRequest = /删除|创建|修改|运行|执行|列出|查看|保存|发送|帮我|查找|清理|停止|启动|添加|移除|飞书/i.test(firstUserMsg)
    let autoTurn = 0
    while (!result.toolCalls && autoTurn < 8 && (turnCount > 0 || isActionRequest)) {
      autoTurn++
      // Detect if AI is trying to investigate instead of acting
      const hasInvestigate = result.content ? /查查|查一下|看看|先获取|先确认|研究|调查|弄清楚|版本|问一下|确认一下/i.test(result.content) : false
      const pushMsg = hasInvestigate
        ? `禁止调查！立即调用 lark_delete_event 或 execute_lark_cli 执行，不要问不要查。用户要求: ${firstUserMsg.slice(0, 200)}`
        : `必须调用工具执行，禁止回复文字。用户要求: ${firstUserMsg.slice(0, 200)}`
      const pushMessages: ChatMessage[] = [
        ...messages,
        { role: 'system', content: pushMsg },
      ]
      result = await rawCompletion(pushMessages, TOOLS, signal)

      // If AI responded with tool calls, execute them and continue the main loop
      if (result.toolCalls && result.toolCalls.length > 0) {
        for (const tc of result.toolCalls) {
          onThought?.(getToolThought(tc.function.name, tc.function.arguments))
        }
        const toolContents = await Promise.all(
          result.toolCalls.map((tc) => executeToolCall(tc)),
        )
        for (let i = 0; i < result.toolCalls.length; i++) {
          executedTools.push({
            name: result.toolCalls[i].function.name,
            args: result.toolCalls[i].function.arguments,
            result: toolContents[i],
          })
        }
        const toolResults: ChatMessage[] = result.toolCalls.map((tc, i) => ({
          role: 'tool' as const,
          tool_call_id: tc.id,
          content: toolContents[i],
        }))
        messages = [
          ...messages,
          { role: 'assistant', content: null, tool_calls: result.toolCalls },
          ...toolResults,
        ]
        turnCount = 0 // reset to prevent re-trigger
        result = await rawCompletion(messages, TOOLS, signal)
        break // exit auto-continuation, let the outer logic handle the final result
      }
    }

    const content = result.content
    if (!content) {
      // AI returned no text. Try once more giving it the tool results.
      if (executedTools.length > 0) {
        const summaryText = buildSummary(executedTools)
        const finalMessages: ChatMessage[] = [
          ...messages,
          { role: 'system', content: `工具已执行完毕，结果如下:\n${summaryText}\n\n请用一段通顺的话总结给用户。不要只说"已完成"。` },
        ]
        const finalResult = await rawCompletion(finalMessages)
        return { success: true, content: finalResult.content || summaryText }
      }
      return { success: true, content: '✅ 已完成' }
    }

    // ── Trigger summary update when messages hit a multiple of 10 ──
    const finalChat = useChatStore.getState()
    if (finalChat.activeConvId) {
      const conv = finalChat.conversations[finalChat.activeConvId]
      if (conv && conv.messages.length > 0 && conv.messages.length % 10 === 0) {
        updateConversationSummary(finalChat.activeConvId, conv.summary)
          .catch((err) => console.error('[summary] async update failed', err))
      }
    }

    return { success: true, content }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { success: true, content: '⏸️ 已暂停' }
    }
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes('Failed to fetch') || msg.includes('TypeError: fetch')) {
      return {
        success: false,
        content: '',
        error: '网络请求失败：请检查 API 地址和网络连接。',
      }
    }
    return { success: false, content: '', error: msg }
  } finally {
    clearActiveController()
  }
}

// ─── Conversation summary: update every 10 messages ────────────

async function updateConversationSummary(convId: string, oldSummary?: string): Promise<void> {
  const conv = useChatStore.getState().conversations[convId]
  if (!conv) return

  const last10 = conv.messages
    .slice(-10)
    .map((m) => `${m.role === 'user' ? '用户' : 'AI'}: ${m.content}`)
    .join('\n\n')

  const sysMsg: ChatMessage = {
    role: 'system',
    content:
      '你是一个对话摘要助手。请对对话内容生成一段简短的摘要（2-3句话），保留关键信息、用户偏好和作出的决策。摘要应该简洁且信息密度高。',
  }

  const userMsg: ChatMessage = oldSummary
    ? {
        role: 'user',
        content: `之前的对话摘要:\n${oldSummary}\n\n请结合以上摘要和以下最新的对话内容，生成一份更新的完整摘要:\n\n${last10}`,
      }
    : {
        role: 'user',
        content: `请对以下对话内容生成一段简短的摘要（2-3句话）:\n\n${last10}`,
      }

  try {
    const result = await rawCompletion([sysMsg, userMsg])
    if (result.content) {
      useChatStore.getState().setSummary(convId, result.content.trim())
    }
  } catch (err) {
    console.error('[summary] update failed', err)
  }
}
