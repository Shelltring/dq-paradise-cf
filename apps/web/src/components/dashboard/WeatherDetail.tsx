import { useEffect, useRef } from 'react';
import { todayInShanghai } from '@tuanzi/shared';
import { describeWeather, type WeatherInfo } from '../../features/weather/api';
import { WeatherIcon } from './WeatherIcon';

const weekdayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function weekday(date: string): string {
  return weekdayLabels[new Date(`${date}T00:00:00`).getDay()] ?? '';
}

export function WeatherDetail({ data, open }: { data: WeatherInfo; open: boolean }) {
  const hourlyRef = useRef<HTMLDivElement>(null);
  const today = todayInShanghai();
  const currentHour = new Date().getHours();
  const hours = data.hourly.filter((hour) => hour.time.startsWith(today));
  const upcoming = data.daily.slice(1);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const container = hourlyRef.current;
      const current = container?.querySelector<HTMLElement>('.weather-hour.is-now');
      if (!container || !current) return;
      const containerRect = container.getBoundingClientRect();
      const currentRect = current.getBoundingClientRect();
      container.scrollLeft += currentRect.left - containerRect.left
        - (containerRect.width - currentRect.width) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <div className="weather-detail">
      <section aria-label="今天分时段">
        <h3 className="weather-detail__title">今天 · 分时段</h3>
        {hours.length ? (
          <div className="weather-hourly" ref={hourlyRef}>
            {hours.map((hour) => {
              const hourNumber = Number(hour.time.slice(11, 13));
              const isNow = hourNumber === currentHour;
              return (
                <div
                  className={`weather-hour${isNow ? ' is-now' : ''}`}
                  key={hour.time}
                  aria-current={isNow ? 'time' : undefined}
                >
                  <time dateTime={hour.time}>{hourNumber}时</time>
                  <WeatherIcon code={hour.code} />
                  <strong>{Math.round(hour.temp)}℃</strong>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="muted-copy">暂无分时段数据。</p>
        )}
      </section>
      <section aria-label="未来六天">
        <h3 className="weather-detail__title">未来六天</h3>
        <div className="weather-daily">
          {upcoming.map((day) => (
            <div className="weather-daily__row" key={day.date}>
              <div className="weather-daily__date">
                <time dateTime={day.date}>
                  {Number(day.date.slice(5, 7))}月{Number(day.date.slice(8, 10))}日
                </time>
                <span>{weekday(day.date)}</span>
              </div>
              <span className="weather-daily__label">
                <WeatherIcon code={day.code} size={18} />
                {describeWeather(day.code)}
              </span>
              <strong>{Math.round(day.min)}℃~{Math.round(day.max)}℃</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
