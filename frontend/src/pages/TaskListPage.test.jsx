import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lookupsApi, tasksApi } from '../api/client'
import TaskListPage from './TaskListPage'

// Raising the number stands for a live update.
const live = vi.hoisted(() => ({ version: 0 }))
vi.mock('../api/useTaskUpdates', () => ({ useTaskUpdates: () => live.version }))

const task = { id: 7, title: 'Fix login', status: 'InProgress', priority: 'High', dueDate: null, assigneeName: 'Sam Lee' }

const open = (path = '/tasks') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TaskListPage />
    </MemoryRouter>,
  )

describe('TaskListPage', () => {
  beforeEach(() => {
    vi.spyOn(lookupsApi, 'users').mockResolvedValue([])
    vi.spyOn(lookupsApi, 'categories').mockResolvedValue([])
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('lists tasks with a link to each', async () => {
    vi.spyOn(tasksApi, 'list').mockResolvedValue({ items: [task], total: 1 })
    open()

    expect((await screen.findByText('Fix login')).getAttribute('href')).toBe('/tasks/7')
    expect(screen.getByRole('cell', { name: 'In progress' })).toBeTruthy()
  })

  it('asks the server again when a filter changes, from the first page', async () => {
    const list = vi.spyOn(tasksApi, 'list').mockResolvedValue({ items: [task], total: 25 })
    open('/tasks?page=2')
    await screen.findByText('Page 2 of 3')

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } })

    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith({ status: 'Pending', pageSize: 10 }, { signal: expect.any(AbortSignal) }))
  })

  it('keeps showing that the filter lists failed after the tasks load', async () => {
    lookupsApi.users.mockRejectedValue(new Error('No users'))
    vi.spyOn(tasksApi, 'list').mockResolvedValue({ items: [task], total: 1 })
    open()

    await screen.findByText('Fix login')

    expect(screen.getByRole('alert').textContent).toContain('No users')
  })

  it('does not leave rows on screen while other filters load', async () => {
    vi.spyOn(tasksApi, 'list')
      .mockResolvedValueOnce({ items: [task], total: 1 })
      .mockReturnValue(new Promise(() => {}))
    open()
    await screen.findByText('Fix login')

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } })

    expect(screen.queryByText('Fix login')).toBeNull()
    expect(screen.getByText('Loading…')).toBeTruthy()
  })

  it('goes back a page, keeping the filters, when a page fails to load', async () => {
    const list = vi.spyOn(tasksApi, 'list').mockRejectedValue(new Error('Network problem'))
    open('/tasks?status=Pending&page=2')
    await screen.findByText('Network problem')

    fireEvent.click(screen.getByText('Previous'))

    await waitFor(() => expect(list.mock.lastCall[0]).toEqual({ status: 'Pending', page: '1', pageSize: 10 }))
  })

  it('shows no pager while a page loads', () => {
    vi.spyOn(tasksApi, 'list').mockReturnValue(new Promise(() => {}))
    open('/tasks?page=2')

    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByText('Previous')).toBeNull()
  })

  it('shows an answer that a live update overtook', async () => {
    let answer
    const list = vi.spyOn(tasksApi, 'list')
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockReturnValue(new Promise(() => {}))
    const tree = () => (
      <MemoryRouter>
        <TaskListPage />
      </MemoryRouter>
    )
    const view = render(tree())
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))

    live.version += 1
    view.rerender(tree())
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    await act(async () => answer({ items: [task], total: 1 }))

    expect(screen.getByText('Fix login')).toBeTruthy()
  })

  it('still refreshes when updates never pause', async () => {
    vi.useFakeTimers()
    const list = vi.spyOn(tasksApi, 'list').mockResolvedValue({ items: [task], total: 1 })
    const tree = () => (
      <MemoryRouter>
        <TaskListPage />
      </MemoryRouter>
    )
    const view = render(tree())

    for (let update = 0; update < 6; update++) {
      live.version += 1
      view.rerender(tree())
      await act(() => vi.advanceTimersByTimeAsync(100))
    }

    expect(list).toHaveBeenCalledTimes(2)
  })

  it('stops a request whose filters are gone', async () => {
    const list = vi.spyOn(tasksApi, 'list').mockReturnValue(new Promise(() => {}))
    open()
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1))

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } })

    expect(list.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('loads afresh when a filter is changed and changed back', async () => {
    const list = vi.spyOn(tasksApi, 'list')
      .mockResolvedValueOnce({ items: [task], total: 25 })
      .mockReturnValue(new Promise(() => {}))
    open()
    await screen.findByText('Fix login')

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } })
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } })

    expect(screen.getByText('Loading…')).toBeTruthy()
    expect(screen.queryByText('Fix login')).toBeNull()
    expect(screen.queryByText('Previous')).toBeNull()
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
    expect(list.mock.lastCall[0]).toEqual({ pageSize: 10 })
  })

  it('says when nothing matches', async () => {
    vi.spyOn(tasksApi, 'list').mockResolvedValue({ items: [], total: 0 })
    open('/tasks?search=zzz')

    expect(await screen.findByText('No tasks match these filters.')).toBeTruthy()
  })
})
