import { useEffect, useState } from 'react';
import { formatTempRange, loadWeather, shortCityName, type WeatherInfo } from '../../features/weather/api';
import { Dialog } from '../ui/Dialog';
import { WeatherDetail } from './WeatherDetail';

export function WeatherWidget() {
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadWeather().then((info) => {
      if (alive && info) setWeather(info);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!weather) return null;
  const city = shortCityName(weather.city);
  return (
    <>
      <button
        type="button"
        className="weather-pill"
        aria-label={`${city}天气详情`}
        onClick={() => setOpen(true)}
      >
        <span className="weather-pill__text">
          <span className="weather-pill__city" title={weather.city}>{city}</span>
          <span className="weather-pill__desc">{weather.label}</span>
        </span>
        <strong className="weather-pill__temp">{formatTempRange(weather.min, weather.max)}</strong>
      </button>
      <Dialog open={open} title={`${weather.city} · 天气`} onClose={() => setOpen(false)}>
        <WeatherDetail data={weather} open={open} />
      </Dialog>
    </>
  );
}
