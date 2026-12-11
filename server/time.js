const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::\d{2})?$/

const pad = (value) => String(value).padStart(2, '0')

const isRealDate = (year, month, day) => {
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

const parseDate = (value) => {
  if (typeof value !== 'string') return null
  const match = DATE_PATTERN.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isRealDate(year, month, day)) return null
  return `${match[1]}-${pad(month)}-${pad(day)}`
}

const parseTime = (value) => {
  if (typeof value !== 'string') return null
  const match = TIME_PATTERN.exec(value.trim())
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  const minutes = hour * 60 + minute
  return {
    hour,
    minute,
    minutes,
    label: `${pad(hour)}:${pad(minute)}`,
  }
}

const minutesToLabel = (minutes) => {
  const bounded = Math.max(0, Math.min(24 * 60, minutes))
  const hour = Math.floor(bounded / 60)
  const minute = bounded % 60
  if (hour === 24) return '24:00'
  return `${pad(hour)}:${pad(minute)}`
}

const addMinutes = (time, amount) => {
  const parsed = parseTime(time)
  if (!parsed) return null
  return minutesToLabel(parsed.minutes + amount)
}

const todayLocal = () => {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

const parseISODate = (value) => {
  const parsed = parseDate(value)
  if (!parsed) return null
  const [year, month, day] = parsed.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const toISODate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const addDays = (date, amount) => {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

const startOfWeek = (date) => {
  const current = new Date(date)
  const diff = (current.getDay() + 6) % 7
  current.setDate(current.getDate() - diff)
  current.setHours(0, 0, 0, 0)
  return current
}

const weekDatesFrom = (value) => {
  const parsed = parseISODate(value) || parseISODate(todayLocal())
  const start = startOfWeek(parsed)
  return Array.from({ length: 7 }, (_, index) => toISODate(addDays(start, index)))
}

// Same-day scheduler: a missing or backwards end becomes one hour later,
// and a start near midnight stops at 23:59 instead of wrapping to 00:xx.
const normalizeEndTime = (startTime, endTime) => {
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

const normalizeEmail = (email) => {
  if (typeof email !== 'string') return ''
  return email.trim().toLowerCase()
}

module.exports = {
  addDays,
  addMinutes,
  minutesToLabel,
  normalizeEmail,
  normalizeEndTime,
  parseDate,
  parseISODate,
  parseTime,
  startOfWeek,
  todayLocal,
  toISODate,
  weekDatesFrom,
}
