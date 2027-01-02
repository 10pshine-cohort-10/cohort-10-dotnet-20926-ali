import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { lookupsApi, tasksApi } from '../api/client'
import { useTaskUpdates } from '../api/useTaskUpdates'
import CsvActions from '../components/CsvActions'
import { PRIORITIES, STATUSES, formatDay, isOverdue, statusLabel } from '../utils/format'

const FILTERS = ['search', 'status', 'priority', 'categoryId', 'assigneeId']
const PAGE_SIZE = 10

export default function TaskListPage() {
  // Filters live in the URL, so they survive "back" and can be linked to.
  const [params, setParams] = useSearchParams()
  // Each answer keeps the query it was for, so that it is never shown under other filters.
  const [loaded, setLoaded] = useState(null)
  const [failure, setFailure] = useState(null)
  const [lookups, setLookups] = useState({ users: [], categories: [] })
  const [lookupError, setLookupError] = useState(null)
  const page = Number(params.get('page')) || 1
  const query = params.toString()
  // Both grow when the list is out of date: a change elsewhere, or an import here.
  const version = useTaskUpdates()
  const [imports, setImports] = useState(0)
  // A change of filters drops what was loaded, so that changing back cannot show an old copy.
  const [shownQuery, setShownQuery] = useState(query)
  if (shownQuery !== query) {
    setShownQuery(query)
    setLoaded(null)
    setFailure(null)
  }
  const result = loaded?.query === query ? loaded : null
  const error = failure?.query === query ? failure.message : null

  useEffect(() => {
    let cancelled = false
    Promise.all([lookupsApi.users(), lookupsApi.categories()])
      .then(([users, categories]) => !cancelled && setLookups({ users, categories }))
      .catch((err) => !cancelled && setLookupError(err.message))
    return () => {
      cancelled = true
    }
  }, [])

  const refresh = useRef(null)

  // Loads the list for these filters, until they change or the page closes.
  useEffect(() => {
    const abort = new AbortController()
    let timer = null
    let sent = 0
    let answered = 0
    const load = () => {
      timer = null
      const request = ++sent
      // A slow old answer never replaces a newer one.
      const isNews = () => {
        if (abort.signal.aborted || request < answered) return false
        answered = request
        return true
      }
      tasksApi
        .list({ ...Object.fromEntries(new URLSearchParams(query)), pageSize: PAGE_SIZE }, { signal: abort.signal })
        .then((data) => {
          if (!isNews()) return
          setLoaded({ ...data, query })
          setFailure(null)
        })
        .catch((err) => isNews() && setFailure({ query, message: err.message }))
    }
    // A short pause avoids one request per typed letter. A waiting request is not put off by further
    // updates, and one on its way is still used, so the list refreshes however often they come.
    refresh.current = () => {
      timer ??= setTimeout(load, 250)
    }
    refresh.current()
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [query])

  useEffect(() => refresh.current(), [version, imports])

  const change = (name, value) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        if (name !== 'page') next.delete('page')
        return next
      },
      { replace: true },
    )

  const filtered = FILTERS.some((name) => params.has(name))
  const pages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1
  // Hidden while loading. After a failed load it stays, so that there is a way back.
  const paged = result ? pages > 1 || page > 1 : Boolean(error) && page > 1

  const filter = (name, label, options) => (
    <label>
      {label}
      <select value={params.get(name) ?? ''} onChange={(e) => change(name, e.target.value)}>
        <option value="">All</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  )

  return (
    <section>
      <div className="page-head">
        <h1>Tasks</h1>
        <Link className="button" to="/tasks/new">New task</Link>
      </div>

      <div className="row">
        <label>
          Search
          <input type="search" maxLength={200} placeholder="Title or description"
            value={params.get('search') ?? ''} onChange={(e) => change('search', e.target.value)} />
        </label>
        {filter('status', 'Status', STATUSES.map((s) => [s, statusLabel(s)]))}
        {filter('priority', 'Priority', PRIORITIES.map((p) => [p, p]))}
        {filter('categoryId', 'Category', lookups.categories.map((c) => [c.id, c.name]))}
        {filter('assigneeId', 'Assignee', lookups.users.map((u) => [u.id, u.fullName]))}
      </div>

      <CsvActions
        filters={Object.fromEntries(FILTERS.map((name) => [name, params.get(name)]))}
        onImported={() => setImports((n) => n + 1)}
      />

      {lookupError && <p className="error" role="alert">Filter lists could not be loaded: {lookupError}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!result && !error && <p className="muted">Loading…</p>}
      {result?.total === 0 && (
        <p className="muted">{filtered ? 'No tasks match these filters.' : 'No tasks yet.'}</p>
      )}

      {result?.items.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Title</th><th>Status</th><th>Priority</th><th>Due</th><th>Assignee</th></tr>
            </thead>
            <tbody>
              {result.items.map((task) => (
                <tr key={task.id}>
                  <td><Link to={`/tasks/${task.id}`}>{task.title}</Link></td>
                  <td>{statusLabel(task.status)}</td>
                  <td>{task.priority}</td>
                  <td className={isOverdue(task) ? 'error' : undefined}>
                    {formatDay(task.dueDate)}{isOverdue(task) && ' (overdue)'}
                  </td>
                  <td>{task.assigneeName ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paged && (
        <div className="actions pager">
          <button type="button" disabled={page <= 1}
            onClick={() => change('page', String(result ? Math.min(page - 1, pages) : page - 1))}>
            Previous
          </button>
          {result && <span>Page {page} of {pages}</span>}
          <button type="button" disabled={!result || page >= pages} onClick={() => change('page', String(page + 1))}>
            Next
          </button>
        </div>
      )}
    </section>
  )
}
