import { useState } from 'react'
import { apiFetch } from '../api'
import { parseISODate, parseTaskLines, startOfWeek, toISODate } from '../time'

export default function AiPlanner({ token, date, blocked, onApply }) {
  const [text, setText] = useState('Design review 45\nDeep work block 90\nPlan tomorrow 30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const handleSuggest = async () => {
    const tasks = parseTaskLines(text).map((task) => ({
      ...task,
      preferredDate: date,
    }))
    if (!tasks.length) {
      setError('Add one task per line.')
      setResult(null)
      return
    }

    setBusy(true)
    setError('')
    try {
      const weekStart = toISODate(startOfWeek(parseISODate(date)))
      const data = await apiFetch('/api/schedule/suggest', {
        method: 'POST',
        token,
        body: JSON.stringify({
          tasks,
          blocked,
          weekStart,
          workStart: '09:00',
          workEnd: '17:00',
        }),
      })
      setResult(data)
    } catch (requestError) {
      setResult(null)
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const sourceCopy = () => {
    if (!result) return ''
    if (result.source === 'groq') {
      return 'Placed by Groq around events already on your week.'
    }
    if (result.warning && result.warning !== 'GROQ_API_KEY is not set.') {
      return 'Groq was unavailable, so Tempo used the built-in planner.'
    }
    return 'Placed by the built-in planner. Set GROQ_API_KEY on the server to use Groq.'
  }

  return (
    <div className="panel ai-panel">
      <div className="page-header">
        <div>
          <h3>Schedule with AI</h3>
          <p className="muted">
            One task per line. Add a duration in minutes, like “Design review 45”. Work
            stays on {date} between 9:00 and 17:00. Sleep is placed that night, not in
            the morning.
          </p>
        </div>
      </div>
      <label>
        Tasks to place
        <textarea
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={'Design review 45\nDeep work block 90'}
        />
      </label>
      {error ? <div className="status error">{error}</div> : null}
      <button className="button primary" type="button" onClick={handleSuggest} disabled={busy}>
        {busy ? 'Scheduling...' : 'Suggest times'}
      </button>
      {result ? (
        <div className="suggestion-list">
          <p className="muted">{sourceCopy()}</p>
          {result.suggestions?.length ? (
            <div className="task-list">
              {result.suggestions.map((item) => (
                <div className="task-item" key={`${item.id}-${item.date}-${item.time}`}>
                  <div>
                    <strong>{item.title}</strong>
                    <div className="muted">
                      {item.date} · {item.time}–{item.endTime}
                    </div>
                    {item.reason ? <div className="muted">{item.reason}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No open blocks left in that work week.</p>
          )}
          {result.unscheduled?.length ? (
            <p className="status warning">Could not place: {result.unscheduled.join(', ')}</p>
          ) : null}
          {result.suggestions?.length ? (
            <button
              className="button ghost"
              type="button"
              onClick={() =>
                onApply(
                  result.suggestions.map((item) => ({
                    title: item.title,
                    description: item.description || '',
                    date: item.date,
                    time: item.time,
                    endTime: item.endTime,
                  }))
                )
              }
            >
              Use this schedule
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
