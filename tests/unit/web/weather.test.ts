import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describeWeather,
  formatTempRange,
  loadWeather,
  shortCityName,
  type WeatherInfo,
} from '../../../apps/web/src/features/weather/api';

const weatherPayload = {
  hourly: {
    time: Array.from({ length: 24 }, (_, hour) => `2026-12-04T${String(hour).padStart(2, '0')}:00`),
    temperature_2m: Array.from({ length: 24 }, (_, hour) => hour),
    weather_code: Array.from({ length: 24 }, () => 61),
  },
  daily: {
    time: [
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
    ],
    weather_code: [61, 3, 0, 71, 2, 80, 95],
    temperature_2m_min: [3.2, 2, 1, -1, 0, 2, 4],
    temperature_2m_max: [9.8, 8, 7, 3, 5, 8, 10],
  },
};

interface Routes {
  ipwho?: unknown;
  ipinfo?: unknown;
  city?: string | null;
  weather?: unknown;
}

function stubFetch(routes: Routes) {
  const fetchMock = vi.fn(async (input: unknown) => {
    const url = String(input);
    if (url.includes('ipwho.is')) {
      if (routes.ipwho === undefined) return { ok: false, json: async () => ({ success: false }) };
      return { ok: true, json: async () => routes.ipwho };
    }
    if (url.includes('ipinfo.io')) {
      if (routes.ipinfo === undefined) return { ok: false, json: async () => ({}) };
      return { ok: true, json: async () => routes.ipinfo };
    }
    if (url.includes('bigdatacloud')) {
      return { ok: true, json: async () => ({ city: routes.city ?? null }) };
    }
    return {
      ok: routes.weather !== undefined && routes.weather !== null,
      json: async () => routes.weather ?? {},
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('weather helpers', () => {
  it('maps wmo weather codes to short Chinese labels', () => {
    expect(describeWeather(0)).toBe('晴');
    expect(describeWeather(3)).toBe('阴');
    expect(describeWeather(61)).toBe('小雨');
    expect(describeWeather(95)).toBe('雷阵雨');
    expect(describeWeather(999)).toBe('多云');
  });

  it('rounds temperature ranges in celsius without decimals', () => {
    expect(formatTempRange(3.2, 9.8)).toBe('3℃~10℃');
    expect(formatTempRange(-2.6, 4.4)).toBe('-3℃~4℃');
  });

  it('drops the trailing 市 from the weather city', () => {
    expect(shortCityName('上海市')).toBe('上海');
    expect(shortCityName('呼和浩特市')).toBe('呼和浩特');
    expect(shortCityName('北京市')).toBe('北京');
    expect(shortCityName('上海')).toBe('上海');
    expect(shortCityName('市')).toBe('市');
  });
});

describe('loadWeather', () => {
  it('resolves the ip location, Chinese city, today summary and forecast details', async () => {
    const fetchMock = stubFetch({
      ipwho: { success: true, latitude: 31.23, longitude: 121.47, city: 'Shanghai' },
      city: '上海市',
      weather: weatherPayload,
    });

    const result = await loadWeather(1_000);
    expect(result).toMatchObject({
      city: '上海市',
      label: '小雨',
      min: 3.2,
      max: 9.8,
    });
    expect(result?.hourly).toHaveLength(24);
    expect(result?.hourly[13]).toEqual({ time: '2026-12-04T13:00', temp: 13, code: 61 });
    expect(result?.daily).toHaveLength(7);
    expect(result?.daily[0]).toEqual({ date: '2026-12-04', code: 61, min: 3.2, max: 9.8 });
    expect(result?.daily[6]).toEqual({ date: '2026-12-10', code: 95, min: 4, max: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('ipwho.is');
    const weatherUrl = String(fetchMock.mock.calls[2]?.[0]);
    expect(weatherUrl).toContain('api.open-meteo.com');
    expect(weatherUrl).toContain('latitude=31.23');
    expect(weatherUrl).toContain('hourly=');
    expect(weatherUrl).toContain('forecast_days=7');
    expect(localStorage.getItem('tuanzi.geo.v1')).toContain('上海市');
  });

  it('reuses the cached ip location within two hours', async () => {
    localStorage.setItem('tuanzi.geo.v1', JSON.stringify({
      lat: 30.27,
      lon: 120.15,
      city: '杭州市',
      savedAt: 1_000,
    }));
    const fetchMock = stubFetch({ weather: weatherPayload });

    await expect(loadWeather(2_000)).resolves.toMatchObject({
      city: '杭州市',
      label: '小雨',
      min: 3.2,
      max: 9.8,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.open-meteo.com');
  });

  it('refreshes the cached ip location after two hours', async () => {
    localStorage.setItem('tuanzi.geo.v1', JSON.stringify({
      lat: 1,
      lon: 2,
      city: '旧城市',
      savedAt: 0,
    }));
    const fetchMock = stubFetch({
      ipwho: { success: true, latitude: 30.27, longitude: 120.15, city: 'Hangzhou' },
      city: '杭州市',
      weather: weatherPayload,
    });

    const twoHoursAndOneMs = 2 * 60 * 60 * 1000 + 1;
    await expect(loadWeather(twoHoursAndOneMs)).resolves.toMatchObject({ city: '杭州市' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('ipwho.is');
  });

  it('falls back to ipinfo when ipwho is unavailable', async () => {
    stubFetch({
      ipinfo: { city: 'Shanghai', loc: '31.2222,121.4581' },
      city: '上海市',
      weather: weatherPayload,
    });

    await expect(loadWeather()).resolves.toMatchObject({ city: '上海市', label: '小雨' });
  });

  it('stays hidden when both ip services fail', async () => {
    const fetchMock = stubFetch({ weather: weatherPayload });

    await expect(loadWeather()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('ipwho.is');
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('ipinfo.io');
  });

  it('falls back to the ip city name when reverse geocoding fails', async () => {
    stubFetch({
      ipwho: { success: true, latitude: 31.23, longitude: 121.47, city: 'Shanghai' },
      weather: weatherPayload,
    });

    await expect(loadWeather()).resolves.toMatchObject({
      city: 'Shanghai',
      label: '小雨',
    });
  });

  it('returns null when the weather api fails', async () => {
    stubFetch({
      ipwho: { success: true, latitude: 31.23, longitude: 121.47, city: 'Shanghai' },
      city: '上海市',
      weather: null,
    });

    await expect(loadWeather()).resolves.toBeNull();
  });

  it('aborts hanging requests after five seconds and stays hidden', async () => {
    localStorage.setItem('tuanzi.geo.v1', JSON.stringify({
      lat: 30.27,
      lon: 120.15,
      city: '杭州市',
      savedAt: 1_000,
    }));
    vi.stubGlobal('fetch', vi.fn((_input: unknown, init?: { signal?: AbortSignal }) => (
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })
    )));
    vi.useFakeTimers();
    try {
      const pending = loadWeather(2_000);
      await vi.advanceTimersByTimeAsync(5_000);
      await expect(pending).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('weather cache', () => {
  const now = Date.UTC(2026, 11, 4, 4, 0, 0);
  const cached: WeatherInfo = {
    city: '上海市',
    label: '小雨',
    min: 3,
    max: 9,
    hourly: [{ time: '2026-12-04T00:00', temp: 5, code: 61 }],
    daily: [{ date: '2026-12-04', code: 61, min: 3, max: 9 }],
  };

  it('reuses cached weather within thirty minutes on the same day', async () => {
    const fetchMock = stubFetch({});
    localStorage.setItem('tuanzi.weather.v1', JSON.stringify({
      savedAt: now - 10 * 60 * 1000,
      day: '2026-12-04',
      data: cached,
    }));

    await expect(loadWeather(now)).resolves.toEqual(cached);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refreshes cached weather after thirty minutes', async () => {
    localStorage.setItem('tuanzi.geo.v1', JSON.stringify({
      lat: 31.23,
      lon: 121.47,
      city: '上海市',
      savedAt: now - 1_000,
    }));
    localStorage.setItem('tuanzi.weather.v1', JSON.stringify({
      savedAt: now - 31 * 60 * 1000,
      day: '2026-12-04',
      data: { ...cached, label: '旧天气' },
    }));
    const fetchMock = stubFetch({ weather: weatherPayload });

    await expect(loadWeather(now)).resolves.toMatchObject({ label: '小雨' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.open-meteo.com');
  });

  it('refreshes cached weather when the day has changed', async () => {
    localStorage.setItem('tuanzi.geo.v1', JSON.stringify({
      lat: 31.23,
      lon: 121.47,
      city: '上海市',
      savedAt: now - 1_000,
    }));
    localStorage.setItem('tuanzi.weather.v1', JSON.stringify({
      savedAt: now - 60 * 1000,
      day: '2026-12-03',
      data: { ...cached, label: '昨天天气' },
    }));
    const fetchMock = stubFetch({ weather: weatherPayload });

    await expect(loadWeather(now)).resolves.toMatchObject({ label: '小雨' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
