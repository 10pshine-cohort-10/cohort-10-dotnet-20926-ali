import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

  it('shows the newest status when its own answer arrives late', async () => {
    const newer = { ...task, status: 'InProgress' }
    vi.spyOn(tasksApi, 'get').mockResolvedValueOnce(task).mockResolvedValue(newer)
    vi.spyOn(tasksApi, 'changeStatus').mockResolvedValue({ ...task, status: 'Completed' })
    open()

    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'Completed' } })

    await waitFor(() => expect(screen.getByLabelText('Status').value).toBe('InProgress'))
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
