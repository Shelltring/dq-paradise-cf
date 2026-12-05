import { useEffect, useState } from 'react';
import { Skeleton } from '../ui/Skeleton';

interface Quote {
  text: string;
  source: string | null;
}

const fallbackQuote: Quote = {
  text: '人间有味是清欢。',
  source: '苏轼《浣溪沙》',
};

export function WarmQuote() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [quote, setQuote] = useState<Quote>(fallbackQuote);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    fetch('https://v1.hitokoto.cn/?c=d&c=i&c=k&c=l&encode=json', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('quote request failed')))
      .then((data: { hitokoto?: unknown; from?: unknown }) => {
        const text = typeof data.hitokoto === 'string' ? data.hitokoto.trim() : '';
        if (!text) throw new Error('empty quote');
        setQuote({
          text,
          source: typeof data.from === 'string' ? data.from : null,
        });
        setStatus('ready');
      })
      .catch(() => setStatus('fallback'))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  if (status === 'loading') {
    return (
      <blockquote className="warm-quote" aria-busy="true">
        <Skeleton lines={2} />
      </blockquote>
    );
  }
  return (
    <blockquote className="warm-quote">
      <p>{quote.text}</p>
      {quote.source ? <footer>— {quote.source}</footer> : null}
    </blockquote>
  );
}
