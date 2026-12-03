import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const { login } = vi.hoisted(() => ({
  login: vi.fn().mockResolvedValue({ user: { id: 'user-1' }, ledgerIds: ['ledger-1'] }),
}));

vi.mock('../../../apps/web/src/lib/auth', () => ({
  useAuth: () => ({ login }),
}));

import LoginPage from '../../../apps/web/src/pages/LoginPage';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderLogin(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<><LoginPage /><LocationProbe /></>} />
        <Route path="/" element={<><LoginPage /><LocationProbe /></>} />
        <Route path="/bills" element={<LocationProbe />} />
        <Route path="/stats" element={<><LoginPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function submitCredentials() {
  await userEvent.type(screen.getByLabelText('邮箱'), 'one@example.test');
  await userEvent.type(screen.getByLabelText('密码'), 'secret');
  await userEvent.click(screen.getByRole('button', { name: '登录' }));
}

describe('LoginPage routing', () => {
  it('goes to bills after login when no explicit route was requested', async () => {
    renderLogin('/');
    await submitCredentials();
    expect(screen.getByTestId('location')).toHaveTextContent('/bills');
  });

  it('keeps an explicitly requested route after login', async () => {
    renderLogin('/stats');
    await submitCredentials();
    expect(screen.getByTestId('location')).toHaveTextContent('/stats');
  });
});
