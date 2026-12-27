import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/AuthContext'
import LoginPage from './LoginPage'

function Address() {
  const { pathname, search } = useLocation()
  return <p>{pathname + search}</p>
}

describe('LoginPage', () => {
  afterEach(cleanup)

  it('returns to the page that asked for sign-in, filters included', async () => {
    const from = { pathname: '/tasks', search: '?status=Pending&page=2' }
    render(
      <AuthContext.Provider value={{ login: vi.fn().mockResolvedValue() }}>
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/tasks" element={<Address />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>,
    )

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'jane@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Passw0rd!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('/tasks?status=Pending&page=2')).toBeTruthy()
  })
})
