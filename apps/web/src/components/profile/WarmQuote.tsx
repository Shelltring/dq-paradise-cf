import { useEffect, useState } from 'react';

interface Quote {
  text: string;
  source: string | null;
}

export function WarmQuote() {
  const [quote, setQuote] = useState<Quote | null>(null);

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
        if (!text) return;
        setQuote({
          text,
          source: typeof data.from === 'string' ? data.from : null,
        });
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  if (!quote) return null;
  return (
    <blockquote className="warm-quote">
      <p>{quote.text}</p>
      {quote.source ? <footer>— {quote.source}</footer> : null}
    </blockquote>
  );
}
