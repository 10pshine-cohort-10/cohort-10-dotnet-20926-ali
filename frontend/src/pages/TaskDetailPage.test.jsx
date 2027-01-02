import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { tasksApi } from '../api/client'
import TaskDetailPage from './TaskDetailPage'

// Raising the number stands for a live update.
const live = vi.hoisted(() => ({ version: 0 }))
vi.mock('../api/useTaskUpdates', () => ({ useTaskUpdates: () => live.version }))

const task = {
  title: 'Fix login', status: 'Pending', priority: 'High', dueDate: null, description: null,
  createdByName: 'Jane Doe', createdAt: '2026-12-17T10:00:00Z', canEdit: true,
}

const screenTree = () => (
  <MemoryRouter initialEntries={['/tasks/7']}>
    <Routes>
      <Route path="/tasks" element={<p>Task list</p>} />
      <Route path="/tasks/:id" element={<TaskDetailPage />} />
    </Routes>
  </MemoryRouter>
)

const open = () => render(screenTree())

describe('TaskDetailPage', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('drops a load error once a later reload works', async () => {
    vi.spyOn(tasksApi, 'get').mockRejectedValueOnce(new Error('Network problem')).mockResolvedValue(task)
    const view = open()
    await screen.findByText('Network problem')

    live.version += 1
    view.rerender(screenTree())

    await screen.findByText('Fix login')
    expect(screen.queryByText('Network problem')).toBeNull()
  })

  it('changes the status', async () => {
    vi.spyOn(tasksApi, 'get').mockResolvedValueOnce(task).mockResolvedValue({ ...task, status: 'Completed' })
    const change = vi.spyOn(tasksApi, 'changeStatus').mockResolvedValue({ ...task, status: 'Completed' })
    open()

    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'Completed' } })

    await waitFor(() => expect(screen.getByLabelText('Status').value).toBe('Completed'))
    expect(change).toHaveBeenCalledWith('7', 'Completed')
  })

  it('keeps newer data when its own answer arrives late and the next load fails', async () => {
    let answer
    vi.spyOn(tasksApi, 'get')
      .mockResolvedValueOnce(task)
      .mockResolvedValueOnce({ ...task, status: 'InProgress' })
      .mockRejectedValue(new Error('Network problem'))
    vi.spyOn(tasksApi, 'changeStatus').mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const view = open()
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'Completed' } })

    live.version += 1
    view.rerender(screenTree())
    await waitFor(() => expect(screen.getByLabelText('Status').value).toBe('InProgress'))
    await act(async () => answer({ ...task, status: 'Completed' }))

    await screen.findByText('Network problem')
    expect(screen.getByLabelText('Status').value).toBe('InProgress')
  })

  it('does not bring a removed task back when a status answer arrives late', async () => {
    let answer
    vi.spyOn(tasksApi, 'get')
      .mockResolvedValueOnce(task)
      .mockRejectedValueOnce(Object.assign(new Error('Task 7 was not found.'), { status: 404 }))
      .mockRejectedValue(new Error('Network problem'))
    vi.spyOn(tasksApi, 'changeStatus').mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const view = open()
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'Completed' } })

    live.version += 1
    view.rerender(screenTree())
    await screen.findByText('Task 7 was not found.')
    await act(async () => answer({ ...task, status: 'Completed' }))

    await screen.findByText('Network problem')
    expect(screen.queryByText('Fix login')).toBeNull()
  })

  it('deletes only after confirmation', async () => {
    vi.spyOn(tasksApi, 'get').mockResolvedValue(task)
    const remove = vi.spyOn(tasksApi, 'remove').mockResolvedValue(null)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    open()

    fireEvent.click(await screen.findByText('Delete'))
    expect(remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByText('Delete'))
    await screen.findByText('Task list')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(remove).toHaveBeenCalledWith('7')
  })

  it('hides edit and delete from someone who cannot edit', async () => {
    vi.spyOn(tasksApi, 'get').mockResolvedValue({ ...task, canEdit: false })
    open()

    await screen.findByText('Fix login')
    expect(screen.queryByText('Edit')).toBeNull()
    expect(screen.queryByText('Delete')).toBeNull()
  })
})
