import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, saveSession } from '../auth/session'
import { useTaskUpdates } from './useTaskUpdates'

const hub = vi.hoisted(() => ({ handlers: {}, start: null, stop: null }))

vi.mock('@microsoft/signalr', () => ({
  LogLevel: {},
  HubConnectionBuilder: class {
    withUrl() { return this }
    withAutomaticReconnect() { return this }
    configureLogging() { return this }
    build() {
      return {
        on: (name, handler) => (hub.handlers[name] = handler),
        onreconnected: (handler) => (hub.handlers.reconnected = handler),
        start: hub.start,
        stop: hub.stop,
      }
    }
  },
}))

describe('useTaskUpdates', () => {
  beforeEach(() => {
    hub.handlers = {}
    hub.start = vi.fn().mockResolvedValue()
    hub.stop = vi.fn()
  })
  afterEach(() => {
    cleanup()
    clearSession()
    vi.useRealTimers()
  })

  const signIn = () =>
    saveSession({ token: 'abc', expiresAt: new Date(Date.now() + 60_000).toISOString(), userId: 1 })

  it('counts the connection, changes and reconnections, and disconnects when unused', async () => {
    signIn()
    const { result, unmount } = renderHook(() => useTaskUpdates())
    await act(async () => {})
    expect(result.current).toBe(1)

    act(() => hub.handlers.tasksChanged())
    act(() => hub.handlers.reconnected())
    expect(result.current).toBe(3)

    unmount()
    await vi.waitFor(() => expect(hub.stop).toHaveBeenCalled())
  })

  it('tries again when the first connection fails', async () => {
    vi.useFakeTimers()
    signIn()
    hub.start.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderHook(() => useTaskUpdates())

    await act(() => vi.advanceTimersByTimeAsync(2000))

    expect(hub.start).toHaveBeenCalledTimes(2)
    expect(result.current).toBe(1)
  })

  it('does not connect without a session', () => {
    renderHook(() => useTaskUpdates())

    expect(hub.start).not.toHaveBeenCalled()
  })
})
