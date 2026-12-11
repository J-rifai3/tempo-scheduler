const pad = (value) => String(value).padStart(2, '0')

export const parseTime = (value) => {
  if (typeof value !== 'string') return null
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return {
    hour,
    minute,
    minutes: hour * 60 + minute,
    label: `${pad(hour)}:${pad(minute)}`,
  }
}

export const minutesToLabel = (minutes) => {
  const bounded = Math.max(0, Math.min(24 * 60, minutes))
  const hour = Math.floor(bounded / 60)
  const minute = bounded % 60
  if (hour === 24) return '24:00'
  return `${pad(hour)}:${pad(minute)}`
}

export const todayLocal = () => {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const toISODate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const parseISODate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export const addDays = (date, amount) => {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

export const startOfWeek = (date) => {
  const current = new Date(date)
  const diff = (current.getDay() + 6) % 7
  current.setDate(current.getDate() - diff)
  current.setHours(0, 0, 0, 0)
  return current
}

export const normalizeEndTime = (startTime, endTime) => {
  const start = parseTime(startTime)
  if (!start) return null
  const end = parseTime(endTime || '')
  if (!end || end.minutes <= start.minutes) {
    const plusHour = start.minutes + 60
    if (plusHour >= 24 * 60) return '23:59'
    return minutesToLabel(plusHour)
  }
  return end.label
}

export const slotEnd = (startTime, endTime) => {
  const start = parseTime(startTime)
  const endLabel = normalizeEndTime(startTime, endTime)
  const end = parseTime(endLabel || '')
  if (!start || !end || end.minutes <= start.minutes) return null
  return end.label
}

const intervalFor = (task) => {
  const start = parseTime(task.time)
  if (!start || !task.date) return null
  const endLabel = normalizeEndTime(task.time, task.end_time || task.endTime)
  const end = parseTime(endLabel || '')
  if (!end || end.minutes <= start.minutes) return null
  return {
    id: task.id ?? null,
    key: task.key ?? null,
    title: task.title || 'Untitled',
    date: task.date,
    time: start.label,
    end_time: end.label,
    start: start.minutes,
    end: end.minutes,
  }
}

export const findConflicts = (tasks) => {
  const byDate = new Map()
  tasks.forEach((task) => {
    const interval = intervalFor(task)
    if (!interval) return
    const group = byDate.get(task.date) || []
    group.push(interval)
    byDate.set(task.date, group)
  })

  const conflicts = []
  byDate.forEach((group, date) => {
    const ordered = [...group].sort((a, b) => a.start - b.start || a.end - b.end)
    for (let i = 0; i < ordered.length; i += 1) {
      for (let j = i + 1; j < ordered.length; j += 1) {
        if (ordered[j].start >= ordered[i].end) break
        conflicts.push({
          date,
          a: side(ordered[i]),
          b: side(ordered[j]),
        })
      }
    }
  })
  return conflicts
}

const side = (interval) => ({
  id: interval.id,
  key: interval.key,
  title: interval.title,
  time: interval.time,
  end_time: interval.end_time,
})

export const conflictsFor = (candidate, tasks) => {
  const marked = { ...candidate, key: candidate.key || 'candidate' }
  return findConflicts([marked, ...tasks]).filter(
    (conflict) => conflict.a.key === marked.key || conflict.b.key === marked.key
  )
}

export const describeConflict = (conflict, focusKey) => {
  const matches = (entry) =>
    focusKey != null && (entry.key === focusKey || entry.id === focusKey)
  if (!matches(conflict.a) && !matches(conflict.b)) {
    return `${conflict.a.title} (${conflict.a.time}–${conflict.a.end_time}) overlaps ${conflict.b.title} (${conflict.b.time}–${conflict.b.end_time})`
  }
  const other = matches(conflict.a) ? conflict.b : conflict.a
  return `Overlaps ${other.title} (${other.time}–${other.end_time})`
}

export const layoutDayTasks = (tasks) => {
  const items = tasks
    .map((task) => {
      const start = parseTime(task.time)
      const end = parseTime(normalizeEndTime(task.time, task.end_time || task.endTime) || '')
      if (!start || !end) return null
      return { task, start: start.minutes, end: end.minutes }
    })
    .filter(Boolean)
    .sort((a, b) => a.start - b.start || a.end - b.end)

  const clusters = []
  let cluster = []
  let clusterEnd = -1
  items.forEach((item) => {
    if (!cluster.length || item.start < clusterEnd) {
      cluster.push(item)
      clusterEnd = Math.max(clusterEnd, item.end)
    } else {
      clusters.push(cluster)
      cluster = [item]
      clusterEnd = item.end
    }
  })
  if (cluster.length) clusters.push(cluster)

  const positioned = []
  clusters.forEach((group) => {
    const columns = []
    const placed = []
    group.forEach((item) => {
      let column = columns.findIndex((end) => end <= item.start)
      if (column === -1) {
        column = columns.length
        columns.push(item.end)
      } else {
        columns[column] = item.end
      }
      placed.push({ ...item, column })
    })
    placed.forEach((entry) => {
      positioned.push({ ...entry, columns: Math.max(columns.length, 1) })
    })
  })
  return positioned
}

export const parseTaskLines = (text) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((line, index) => {
      const match = line.match(/^(.*?)(?:\s+(\d+))?\s*(?:m|min|minutes)?$/i)
      const title = (match?.[1] || '').trim()
      const duration = match?.[2] ? Number(match[2]) : 60
      return {
        id: `line-${index + 1}`,
        title,
        durationMinutes: duration,
      }
    })
    .filter((task) => task.title)
