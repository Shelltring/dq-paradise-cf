import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WarmQuote } from '../../../apps/web/src/components/profile/WarmQuote';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WarmQuote', () => {
  it('shows a skeleton while the request is pending', () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => undefined)));
    render(<WarmQuote />);
    expect(screen.getByLabelText('正在加载')).toBeInTheDocument();
    expect(screen.queryByText(/人间有味是清欢/)).not.toBeInTheDocument();
  });

  it('renders a quote when the request succeeds', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ hitokoto: '今天也要好好吃饭。', from: '生活' }),
    }));
    render(<WarmQuote />);
    expect(await screen.findByText('今天也要好好吃饭。')).toBeInTheDocument();
    expect(screen.getByText('— 生活')).toBeInTheDocument();
  });

  it('falls back to a poem when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    render(<WarmQuote />);
    expect(await screen.findByText('人间有味是清欢。')).toBeInTheDocument();
    expect(screen.getByText('— 苏轼《浣溪沙》')).toBeInTheDocument();
  });
});
