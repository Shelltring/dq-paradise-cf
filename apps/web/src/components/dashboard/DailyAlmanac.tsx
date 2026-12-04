import { useMemo } from 'react';
import {
  createAlmanac,
  parseIsoDate,
  FORTUNE_CATEGORY_LABELS,
  type FortuneItem,
} from 'acer-almanac';
import { todayInShanghai } from '@tuanzi/shared';

export interface AlmanacEntry {
  activity: string;
  category: string | null;
  description: string;
}

export interface AlmanacData {
  lunar: string;
  year: string;
  weekday: string;
  yi: AlmanacEntry[];
  ji: AlmanacEntry[];
}

function toEntry(item: FortuneItem): AlmanacEntry {
  return {
    activity: item.activity,
    category: item.category ? FORTUNE_CATEGORY_LABELS[item.category] : null,
    description: item.description,
  };
}

export function getAlmanac(date: string): AlmanacData {
  const parsed = parseIsoDate(date.slice(0, 10));
  if (!parsed) throw new Error('日期格式不合法');
  const result = createAlmanac(parsed);
  return {
    lunar: `农历${result.lunar.month}${result.lunar.day}`,
    year: `${result.lunar.yearName}(${result.lunar.zodiac})年`,
    weekday: result.weekday,
    yi: result.fortune.good.map(toEntry),
    ji: result.fortune.bad.map(toEntry),
  };
}

function AlmanacPanel({ tone, label, items }: {
  tone: 'yi' | 'ji';
  label: string;
  items: AlmanacEntry[];
}) {
  return (
    <div className={`almanac-panel almanac-panel--${tone}`}>
      <span className="almanac-panel__mark" aria-hidden="true">{label}</span>
      <ul className="almanac-panel__list" aria-label={`今日${label}`}>
        {items.map((item) => (
          <li key={item.activity}>
            <div className="almanac-panel__title">
              <strong>{item.activity}</strong>
              {item.category ? <span>{item.category}</span> : null}
            </div>
            <p>{item.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DailyAlmanac() {
  const almanac = useMemo(() => getAlmanac(todayInShanghai()), []);
  return (
    <section className="almanac" aria-label="今日黄历">
      <header className="almanac__head">
        <div>
          <p className="section-heading__eyebrow">ALMANAC · 今日黄历</p>
          <h2>{almanac.lunar}</h2>
        </div>
        <p className="almanac__meta">{almanac.year} · {almanac.weekday}</p>
      </header>
      <div className="almanac__panels">
        <AlmanacPanel tone="yi" label="宜" items={almanac.yi} />
        <AlmanacPanel tone="ji" label="忌" items={almanac.ji} />
      </div>
    </section>
  );
}
