import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { categoriesApi, lookupsApi, usersApi } from '../api/client'
import { AuthContext } from '../auth/AuthContext'
import AdminPage from './AdminPage'

const open = () =>
  render(
    <AuthContext.Provider value={{ user: { id: 1 } }}>
      <AdminPage />
    </AuthContext.Provider>,
  )

describe('AdminPage', () => {
  beforeEach(() => {
    vi.spyOn(usersApi, 'manage').mockResolvedValue([
      { id: 1, fullName: 'Ada', email: 'ada@example.com', role: 'Admin' },
      { id: 2, fullName: 'Sam', email: 'sam@example.com', role: 'User' },
    ])
    vi.spyOn(lookupsApi, 'categories').mockResolvedValue([{ id: 1, name: 'Work' }])
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('changes another role but not your own', async () => {
    const change = vi.spyOn(usersApi, 'changeRole').mockResolvedValue({})
    open()

    expect((await screen.findByLabelText('Role of Ada')).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Role of Sam'), { target: { value: 'Admin' } })

    await waitFor(() => expect(change).toHaveBeenCalledWith(2, 'Admin'))
  })

  it('does not allow a change before the lists have loaded', async () => {
    lookupsApi.categories.mockReturnValue(new Promise(() => {}))
    open()

    expect(screen.getByText('Add').disabled).toBe(true)
  })

  it('waits for the latest load when the effect runs twice', async () => {
    let finishLatest
    lookupsApi.categories
      .mockResolvedValueOnce([])
      .mockReturnValueOnce(new Promise((resolve) => (finishLatest = resolve)))
    render(
      <StrictMode>
        <AuthContext.Provider value={{ user: { id: 1 } }}>
          <AdminPage />
        </AuthContext.Provider>
      </StrictMode>,
    )

    await act(async () => {})
    expect(screen.getByText('Add').disabled).toBe(true)
    await act(async () => finishLatest([{ id: 1, name: 'Work' }]))

    expect(screen.getByText('Add').disabled).toBe(false)
  })

  it('says a change was saved when only the reload fails', async () => {
    vi.spyOn(categoriesApi, 'create').mockResolvedValue({})
    open()
    await screen.findByText('Work')
    lookupsApi.categories.mockRejectedValue(new Error('Offline'))

    const input = screen.getByLabelText('New category')
    fireEvent.change(input, { target: { value: 'Errands' } })
    fireEvent.click(screen.getByText('Add'))

    expect((await screen.findByRole('alert')).textContent).toBe('Saved, but the lists could not be reloaded: Offline')
    expect(input.value).toBe('')
  })

  it('adds a category and shows why it failed', async () => {
    const create = vi
      .spyOn(categoriesApi, 'create')
      .mockRejectedValue(new Error('A category with this name already exists.'))
    open()
    await screen.findByText('Work')

    fireEvent.change(screen.getByLabelText('New category'), { target: { value: 'work' } })
    fireEvent.click(screen.getByText('Add'))

    expect((await screen.findByRole('alert')).textContent).toContain('already exists')
    expect(create).toHaveBeenCalledWith({ name: 'work' })
  })
})
