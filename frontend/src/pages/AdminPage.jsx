import { useCallback, useEffect, useRef, useState } from 'react'
import { categoriesApi, lookupsApi, usersApi } from '../api/client'
import { useAuth } from '../auth/useAuth'

export default function AdminPage() {
  const { user: me } = useAuth()
  const [users, setUsers] = useState([])
  const [categories, setCategories] = useState([])
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState(null)
  // One change at a time: a second one could overwrite a draft or be overtaken by an older reload.
  // It starts on, so that a change cannot be overtaken by the first load either.
  // What the page is waiting for; the controls are off meanwhile.
  const [busy, setBusy] = useState('Loading…')

  const latestLoad = useRef(0)
  const load = useCallback(() => {
    const request = ++latestLoad.current
    return Promise.all([usersApi.manage(), lookupsApi.categories()]).then(([people, list]) => {
      // An older answer must not replace a newer one.
      if (request !== latestLoad.current) return
      setUsers(people)
      setCategories(list)
    })
  }, [])

  useEffect(() => {
    // In development the effect runs twice, so only the run that stays may switch the form on.
    let cancelled = false
    load()
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setBusy(null))
    return () => {
      cancelled = true
    }
  }, [load])

  // Makes a change, then reloads so the screen shows what the server has.
  const run = async (action) => {
    setError(null)
    setBusy('Saving…')
    try {
      await action()
    } catch (err) {
      setError(err.message)
      setBusy(null)
      return false
    }
    // The change is made, so a failed reload is reported as just that.
    try {
      await load()
    } catch (err) {
      setError(`Saved, but the lists could not be reloaded: ${err.message}`)
    }
    setBusy(null)
    return true
  }

  const addCategory = async (event) => {
    event.preventDefault()
    if (await run(() => categoriesApi.create({ name }))) setName('')
  }

  const renameCategory = async (event) => {
    event.preventDefault()
    const { id, name: newName, description } = editing
    if (await run(() => categoriesApi.update(id, { name: newName, description }))) setEditing(null)
  }

  const removeCategory = (category) => {
    if (window.confirm(`Delete category "${category.name}"? Its tasks stay, without a category.`)) {
      void run(() => categoriesApi.remove(category.id))
    }
  }

  return (
    <section>
      <h1>Admin</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {busy && <p className="muted" role="status">{busy}</p>}

      <h2>Users</h2>
      <p className="muted">A new role applies at once: that person has to sign in again.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Email</th><th>Role</th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.fullName}</td>
                <td>{u.email}</td>
                <td>
                  <select aria-label={`Role of ${u.fullName}`} value={u.role} disabled={Boolean(busy) || u.id === me.id}
                    onChange={(e) => run(() => usersApi.changeRole(u.id, e.target.value))}>
                    <option value="User">User</option>
                    <option value="Admin">Admin</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="section-gap">Categories</h2>
      <div className="table-wrap">
        <table>
          <tbody>
            {categories.map((category) => (
              <tr key={category.id}>
                {editing?.id === category.id ? (
                  <td colSpan={2}>
                    <form className="actions" onSubmit={renameCategory}>
                      <input aria-label="Category name" required maxLength={50} value={editing.name} disabled={Boolean(busy)}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                      <button type="submit" disabled={Boolean(busy)}>Save</button>
                      <button type="button" disabled={Boolean(busy)} onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  </td>
                ) : (
                  <>
                    <td>{category.name}</td>
                    <td>
                      <div className="actions">
                        <button type="button" disabled={Boolean(busy)} onClick={() => setEditing(category)}>Rename</button>
                        <button type="button" className="danger" disabled={Boolean(busy)} onClick={() => removeCategory(category)}>Delete</button>
                      </div>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form className="inline-form" onSubmit={addCategory}>
        <label>
          New category
          <input required maxLength={50} value={name} disabled={Boolean(busy)} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" disabled={Boolean(busy)}>Add</button>
      </form>
    </section>
  )
}
