import { Link } from 'react-router-dom'
import { useAuth } from '../auth'

export default function Home() {
  const { token } = useAuth()

  return (
    <section className="page hero">
      <div className="hero-content">
        <span className="chip">Weekly scheduler</span>
        <h1>
          Plan the week. <span className="accent">Catch the overlaps.</span>
        </h1>
        <p>
          TempoScheduler is a weekly board for tasks and meetings. Conflicts show up as
          you set a time, and the scheduler can place a list of work around what is
          already booked.
        </p>
        <div className="hero-actions">
          <Link className="button primary" to={token ? '/tasks' : '/login'}>
            {token ? 'Plan your week' : 'Get started'}
          </Link>
          <Link className="button ghost" to="/schedule">
            View schedule
          </Link>
        </div>
        <div className="feature-row">
          <article>
            <h3>Weekly board</h3>
            <p>Seven days, hour by hour, for the week you are actually planning.</p>
          </article>
          <article>
            <h3>Live conflicts</h3>
            <p>Overlaps appear as soon as a time is chosen, then again on the calendar.</p>
          </article>
          <article>
            <h3>Redo with Groq</h3>
            <p>Ask Groq for a better week. The calendar and the plan update together.</p>
          </article>
        </div>
      </div>
      <div className="hero-panel">
        <div className="panel">
          <h3>Today at a glance</h3>
          <ul className="timeline">
            <li>
              <span>09:00</span>
              <span>Team sync</span>
            </li>
            <li>
              <span>11:30</span>
              <span>Design review</span>
            </li>
            <li>
              <span>14:15</span>
              <span>Deep work block</span>
            </li>
            <li>
              <span>17:00</span>
              <span>Wrap + plan tomorrow</span>
            </li>
          </ul>
          <p className="muted">Add your own tasks and keep momentum.</p>
        </div>
      </div>
    </section>
  )
}
