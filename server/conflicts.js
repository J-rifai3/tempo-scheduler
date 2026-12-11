const { normalizeEndTime, parseTime } = require('./time')

const intervalFor = (task) => {
  const start = parseTime(task.time)
  if (!start) return null
  const endLabel = normalizeEndTime(task.time, task.end_time || task.endTime)
  const end = parseTime(endLabel)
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

const overlaps = (left, right) => left.start < right.end && right.start < left.end

const findConflicts = (tasks) => {
  const byDate = new Map()
  tasks.forEach((task) => {
    const interval = intervalFor(task)
    if (!interval || !task.date) return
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
        if (!overlaps(ordered[i], ordered[j])) continue
        conflicts.push({
          date,
          a: publicSide(ordered[i]),
          b: publicSide(ordered[j]),
        })
      }
    }
  })
  return conflicts
}

const publicSide = (interval) => ({
  id: interval.id,
  key: interval.key,
  title: interval.title,
  time: interval.time,
  end_time: interval.end_time,
})

const conflictsInvolving = (candidate, tasks) => {
  const marked = { ...candidate, key: candidate.key || 'candidate' }
  return findConflicts([marked, ...tasks]).filter(
    (conflict) => conflict.a.key === marked.key || conflict.b.key === marked.key
  )
}

module.exports = {
  conflictsInvolving,
  findConflicts,
  intervalFor,
}
