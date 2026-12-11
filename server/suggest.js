const {
  minutesToLabel,
  normalizeEndTime,
  parseDate,
  parseTime,
  weekDatesFrom,
} = require('./time')

const DEFAULT_WORK_START = '09:00'
const DEFAULT_WORK_END = '17:00'
const NIGHT_START = 21 * 60
const NIGHT_END = 23 * 60 + 59

const isNightTask = (task) =>
  /\b(sleep|nap|bedtime|wind down)\b/i.test(`${task?.title || ''} ${task?.description || ''}`)

const lockedDate = (task) => task.currentDate || task.preferredDate || null

const windowFor = (task, workStart, workEnd) =>
  isNightTask(task) ? { start: NIGHT_START, end: NIGHT_END } : { start: workStart, end: workEnd }

const cleanText = (value, max) => {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

const normalizeRequestTask = (task, index) => {
  const title = cleanText(task?.title, 200)
  if (!title) return null
  const duration = Number(task?.durationMinutes)
  const durationMinutes = Number.isFinite(duration)
    ? Math.max(15, Math.min(240, Math.round(duration)))
    : 60
  return {
    id: cleanText(task?.id, 40) || `task-${index + 1}`,
    title,
    description: cleanText(task?.description, 2000),
    durationMinutes,
    preferredDate: parseDate(task?.preferredDate || '') || null,
    currentDate: parseDate(task?.currentDate || '') || null,
    currentTime: parseTime(task?.currentTime || '')?.label || null,
  }
}

const normalizeBlocked = (task, index) => {
  const date = parseDate(task?.date || '')
  const time = parseTime(task?.time || '')
  if (!date || !time || !cleanText(task?.title, 200)) return null
  const endTime = normalizeEndTime(time.label, task?.endTime || task?.end_time)
  if (!endTime || parseTime(endTime).minutes <= time.minutes) return null
  return {
    id: task?.id ?? null,
    key: `blocked-${index}`,
    title: cleanText(task.title, 200),
    date,
    time: time.label,
    end_time: endTime,
  }
}

const slotIsFree = (date, start, end, busy) =>
  !busy.some(
    (block) => block.date === date && start < block.end && block.start < end
  )

const firstFreeSlot = (dates, duration, busy, dayStart, dayEnd, preferredDate, lockDay) => {
  const ordered = preferredDate
    ? lockDay
      ? [preferredDate]
      : [preferredDate, ...dates.filter((date) => date !== preferredDate)]
    : dates
  for (const date of ordered) {
    if (!dates.includes(date)) continue
    for (let cursor = dayStart; cursor + duration <= dayEnd; cursor += 15) {
      if (slotIsFree(date, cursor, cursor + duration, busy)) {
        return {
          date,
          time: minutesToLabel(cursor),
          endTime: minutesToLabel(cursor + duration),
        }
      }
    }
  }
  return null
}

const busyFromTasks = (tasks) =>
  tasks
    .map((task) => {
      const start = parseTime(task.time)
      const end = parseTime(task.end_time || task.endTime)
      if (!start || !end) return null
      return { date: task.date, start: start.minutes, end: end.minutes }
    })
    .filter(Boolean)

const suggestHeuristic = ({ tasks, existing, blocked, weekStart, workStart, workEnd }) => {
  const dates = weekDatesFrom(weekStart)
  const dayStart = parseTime(workStart || DEFAULT_WORK_START)?.minutes ?? 9 * 60
  const dayEnd = parseTime(workEnd || DEFAULT_WORK_END)?.minutes ?? 17 * 60
  const windowStart = dayStart < dayEnd ? dayStart : 9 * 60
  const windowEnd = dayStart < dayEnd ? dayEnd : 17 * 60
  const busy = busyFromTasks([...existing, ...blocked])
  const suggestions = []
  const unscheduled = []

  tasks.forEach((task) => {
    const day = lockedDate(task)
    const bounds = windowFor(task, windowStart, windowEnd)
    const slot = firstFreeSlot(
      dates,
      task.durationMinutes,
      busy,
      bounds.start,
      bounds.end,
      day,
      Boolean(day)
    )
    if (!slot) {
      unscheduled.push(task.title)
      return
    }
    busy.push({
      date: slot.date,
      start: parseTime(slot.time).minutes,
      end: parseTime(slot.endTime).minutes,
    })
    suggestions.push({
      id: task.id,
      title: task.title,
      description: task.description,
      date: slot.date,
      time: slot.time,
      endTime: slot.endTime,
      reason: isNightTask(task)
        ? 'Sleep stays on this day and starts at night.'
        : 'Open time on the same day.',
    })
  })

  return { suggestions, unscheduled, dates }
}

const suggestionIsValid = (suggestion, task, dates, workStart, workEnd, busy) => {
  if (!suggestion || suggestion.id !== task.id) return false
  if (!dates.includes(suggestion.date)) return false
  const start = parseTime(suggestion.time)
  const end = parseTime(suggestion.endTime)
  if (!start || !end || end.minutes <= start.minutes) return false
  if (end.minutes - start.minutes < task.durationMinutes) return false
  const day = lockedDate(task)
  if (day && suggestion.date !== day) return false
  const bounds = windowFor(task, workStart, workEnd)
  if (start.minutes < bounds.start || end.minutes > bounds.end) return false
  return slotIsFree(suggestion.date, start.minutes, end.minutes, busy)
}

const buildPrompt = ({ tasks, existing, blocked, dates, workStart, workEnd }) =>
  JSON.stringify({
    week: dates,
    workStart: minutesToLabel(workStart),
    workEnd: minutesToLabel(workEnd),
    alreadyBooked: [...existing, ...blocked].map((task) => ({
      title: task.title,
      date: task.date,
      time: task.time,
      endTime: task.end_time,
    })),
    tasks: tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      durationMinutes: task.durationMinutes,
      date: lockedDate(task),
      currentTime: task.currentTime,
      kind: isNightTask(task) ? 'night' : 'work',
    })),
  })

const systemPrompt = (mode) => {
  const shared = [
    'Reply with JSON only: {"suggestions":[{"id","title","description","date","time","endTime","reason"}]}.',
    'Each task has a fixed date. Use that date exactly. Never move a task to another day.',
    'time and endTime are 24-hour HH:MM on that same date. endTime is later the same day, never past 23:59, and at least durationMinutes after time.',
    'Never overlap another suggestion or an already booked block. Keep the ids, titles, and descriptions you were given.',
    'kind "work" stays inside workStart–workEnd. Put meetings, calls, and syncs in the morning. Put long focus, practice, and deep work in late morning. Put a break between long blocks, not at the start of the day. Put short admin after lunch.',
    'kind "night" is sleep or rest. Start it at 21:00 or later, around 22:00 for a short block. Never schedule sleep at 09:00 or anywhere in the work morning.',
    'If the current time already follows these rules, keep it.',
    'reason is one sentence about why this clock time fits this task.',
  ].join(' ')
  return mode === 'redo'
    ? `You reorder clock times for an existing day. You do not rebuild the week. ${shared}`
    : `You place tasks onto the date each task already has. ${shared}`
}

const readModelJson = (content) => {
  const trimmed = String(content || '').trim()
  try {
    return JSON.parse(trimmed)
  } catch (error) {
    const match = trimmed.match(/\{[\s\S]*\}/)
    if (!match) throw error
    return JSON.parse(match[0])
  }
}

const askGroq = async ({ tasks, existing, blocked, dates, workStart, workEnd, mode }) => {
  const apiKey = process.env.GROQ_API_KEY
  if (!apiKey) {
    return { suggestions: null, warning: 'GROQ_API_KEY is not set.' }
  }

  const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b'
  const messages = [
    { role: 'system', content: systemPrompt(mode) },
    {
      role: 'user',
      content: buildPrompt({ tasks, existing, blocked, dates, workStart, workEnd }),
    },
  ]

  const requestGroq = (jsonMode) =>
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        messages,
      }),
    })

  let response = await requestGroq(true)
  if (response.status === 400) {
    response = await requestGroq(false)
  }
  if (response.status === 401) {
    return { suggestions: null, warning: 'Groq rejected the API key.' }
  }
  if (!response.ok) {
    return { suggestions: null, warning: 'Groq could not build a schedule.' }
  }

  const payload = await response.json()
  const content = payload.choices?.[0]?.message?.content
  const parsed = readModelJson(content)
  const list = Array.isArray(parsed?.suggestions) ? parsed.suggestions : null
  if (!list) {
    return { suggestions: null, warning: 'Groq returned an unexpected schedule.' }
  }
  return { suggestions: list, warning: '' }
}

const suggestSchedule = async (input) => {
  const tasks = (Array.isArray(input.tasks) ? input.tasks : [])
    .map(normalizeRequestTask)
    .filter(Boolean)
    .slice(0, 20)
  if (!tasks.length) {
    const error = new Error('Add at least one task to schedule.')
    error.status = 400
    throw error
  }

  const dates = weekDatesFrom(input.weekStart)
  const mode = input.mode === 'redo' ? 'redo' : 'place'
  const workStart = parseTime(input.workStart || DEFAULT_WORK_START)?.minutes ?? 9 * 60
  const requestedEnd = parseTime(input.workEnd || DEFAULT_WORK_END)?.minutes ?? 17 * 60
  const workEnd = requestedEnd > workStart ? requestedEnd : 17 * 60
  const existing = input.existing || []
  const blocked = (Array.isArray(input.blocked) ? input.blocked : [])
    .map(normalizeBlocked)
    .filter(Boolean)

  const fallback = () => {
    const planned = suggestHeuristic({
      tasks,
      existing,
      blocked,
      weekStart: dates[0],
      workStart: minutesToLabel(workStart),
      workEnd: minutesToLabel(workEnd),
    })
    return {
      source: 'heuristic',
      weekStart: dates[0],
      weekEnd: dates[6],
      suggestions: planned.suggestions,
      unscheduled: planned.unscheduled,
    }
  }

  let modelSuggestions = null
  let warning = ''
  try {
    const result = await askGroq({ tasks, existing, blocked, dates, workStart, workEnd, mode })
    modelSuggestions = result.suggestions
    warning = result.warning
  } catch (error) {
    warning = 'Groq could not build a schedule.'
  }

  if (!modelSuggestions) {
    const planned = fallback()
    return { ...planned, warning }
  }

  const busy = busyFromTasks([...existing, ...blocked])
  const accepted = []
  const remaining = []
  let usedModel = false
  tasks.forEach((task) => {
    const match = modelSuggestions.find((item) => item?.id === task.id)
    const suggestion = match
      ? {
          id: task.id,
          title: task.title,
          description: task.description,
          date: parseDate(match.date || ''),
          time: parseTime(match.time || '')?.label,
          endTime: parseTime(match.endTime || match.end_time || '')?.label,
          reason: cleanText(match.reason, 240) || (mode === 'redo' ? 'Best open time for this task.' : 'Placed by Groq.'),
        }
      : null
    if (suggestion && suggestionIsValid(suggestion, task, dates, workStart, workEnd, busy)) {
      busy.push({
        date: suggestion.date,
        start: parseTime(suggestion.time).minutes,
        end: parseTime(suggestion.endTime).minutes,
      })
      accepted.push(suggestion)
      usedModel = true
    } else {
      remaining.push(task)
    }
  })

  if (remaining.length) {
    const repaired = suggestHeuristic({
      tasks: remaining,
      existing: [
        ...existing,
        ...blocked,
        ...accepted.map((item) => ({
          title: item.title,
          date: item.date,
          time: item.time,
          end_time: item.endTime,
        })),
      ],
      blocked: [],
      weekStart: dates[0],
      workStart: minutesToLabel(workStart),
      workEnd: minutesToLabel(workEnd),
    })
    return {
      source: usedModel ? 'groq' : 'heuristic',
      weekStart: dates[0],
      weekEnd: dates[6],
      suggestions: [...accepted, ...repaired.suggestions],
      unscheduled: repaired.unscheduled,
      warning,
    }
  }

  return {
    source: 'groq',
    weekStart: dates[0],
    weekEnd: dates[6],
    suggestions: accepted,
    unscheduled: [],
    warning: '',
  }
}

module.exports = {
  suggestHeuristic,
  suggestSchedule,
}
