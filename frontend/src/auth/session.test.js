import { beforeEach, describe, expect, it, vi } from 'vitest'

const response = (minutes) => ({
  token: 'abc',
  expiresAt: new Date(Date.now() + minutes * 60_000).toISOString(),
  userId: 1,
  fullName: 'Jane Doe',
  email: 'jane@example.com',
  role: 'User',
})

const load = () => import('./session')

describe('session', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.resetModules()
  })

  it('restores a live session after a reload', async () => {
    ;(await load()).saveSession(response(30))
    vi.resetModules()

    expect((await load()).getSession().user.fullName).toBe('Jane Doe')
  })

  it('does not restore an expired session', async () => {
    ;(await load()).saveSession(response(-1))
    vi.resetModules()

    expect((await load()).getSession()).toBeNull()
  })

  it('ignores a damaged stored value', async () => {
    localStorage.setItem('tm_session', '{not json')

    expect((await load()).getSession()).toBeNull()
  })

  it('follows a sign-out made in another tab', async () => {
    const session = await load()
    session.saveSession(response(30))
    const listener = vi.fn()
    session.subscribe(listener)

    localStorage.removeItem('tm_session')
    window.dispatchEvent(new StorageEvent('storage', { key: 'tm_session' }))

    expect(session.getSession()).toBeNull()
    expect(listener).toHaveBeenCalled()
  })

  it('keeps a newer session from another tab when an old one ends', async () => {
    const session = await load()
    session.saveSession(response(30))
    // The other tab has written, but its storage event has not arrived yet.
    const newer = { ...JSON.parse(localStorage.getItem('tm_session')), token: 'newer' }
    localStorage.setItem('tm_session', JSON.stringify(newer))

    session.endSession('abc')

    expect(session.getSession().token).toBe('newer')
    expect(localStorage.getItem('tm_session')).not.toBeNull()
  })

  it('ends its own session', async () => {
    const session = await load()
    session.saveSession(response(30))

    session.endSession('abc')

    expect(session.getSession()).toBeNull()
    expect(localStorage.getItem('tm_session')).toBeNull()
  })

  it('keeps the sign-in when it cannot be stored', async () => {
    const session = await load()
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })

    expect(() => session.saveSession(response(30))).not.toThrow()
    expect(session.getSession().user.fullName).toBe('Jane Doe')
    set.mockRestore()
  })

  it('signs out even when storage cannot be written', async () => {
    const session = await load()
    session.saveSession(response(30))
    const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    expect(() => session.clearSession()).not.toThrow()
    expect(session.getSession()).toBeNull()
    remove.mockRestore()
  })
})
