import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WarmQuote } from '../../../apps/web/src/components/profile/WarmQuote';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WarmQuote', () => {
  it('renders a quote when the request succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hitokoto: '今天也要好好吃饭。', from: '生活' }),
    }));
    render(<WarmQuote />);
    expect(await screen.findByText('今天也要好好吃饭。')).toBeInTheDocument();
    expect(screen.getByText('— 生活')).toBeInTheDocument();
  });

  it('renders nothing when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    const { container } = render(<WarmQuote />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
