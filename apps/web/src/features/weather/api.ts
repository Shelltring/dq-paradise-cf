export interface WeatherHour {
  time: string;
  temp: number;
  code: number;
}

export interface WeatherDay {
  date: string;
  code: number;
  min: number;
  max: number;
}

export interface WeatherInfo {
  city: string;
  label: string;
  min: number;
  max: number;
  hourly: WeatherHour[];
  daily: WeatherDay[];
}

const GEO_CACHE_KEY = 'tuanzi.geo.v1';
const GEO_TTL_MS = 2 * 60 * 60 * 1000;
const WEATHER_CACHE_KEY = 'tuanzi.weather.v1';
const WEATHER_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

async function requestJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const weatherLabels: Record<number, string> = {
  0: '晴',
  1: '晴间多云',
  2: '多云',
  3: '阴',
  45: '雾',
  48: '雾凇',
  51: '毛毛雨',
  53: '毛毛雨',
  55: '毛毛雨',
  56: '冻雨',
  57: '冻雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  66: '冻雨',
  67: '冻雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  77: '雪粒',
  80: '阵雨',
  81: '阵雨',
  82: '强阵雨',
  85: '阵雪',
  86: '阵雪',
  95: '雷阵雨',
  96: '雷暴冰雹',
  99: '雷暴冰雹',
};

export function describeWeather(code: number): string {
  return weatherLabels[code] ?? '多云';
}

export function formatTempRange(min: number, max: number): string {
  return `${Math.round(min)}℃~${Math.round(max)}℃`;
}

export function shortCityName(city: string): string {
  return city.length > 1 && city.endsWith('市') ? city.slice(0, -1) : city;
}

interface GeoCache {
  lat: number;
  lon: number;
  city: string | null;
  savedAt: number;
}

function readGeoCache(now: number): GeoCache | null {
  try {
    const raw = localStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GeoCache>;
    if (
      typeof parsed.lat !== 'number'
      || typeof parsed.lon !== 'number'
      || typeof parsed.savedAt !== 'number'
      || now - parsed.savedAt > GEO_TTL_MS
    ) {
      return null;
    }
    return {
      lat: parsed.lat,
      lon: parsed.lon,
      city: typeof parsed.city === 'string' ? parsed.city : null,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

function writeGeoCache(geo: GeoCache): void {
  try {
    localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(geo));
  } catch {
    // 存储不可用时忽略，下次重新定位
  }
}

interface WeatherCache {
  savedAt: number;
  day: string;
  data: WeatherInfo;
}

function shanghaiDay(now: number): string {
  return new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

function readWeatherCache(now: number): WeatherInfo | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WeatherCache>;
    if (
      typeof parsed.savedAt !== 'number'
      || typeof parsed.day !== 'string'
      || !parsed.data
      || now - parsed.savedAt > WEATHER_TTL_MS
      || parsed.day !== shanghaiDay(now)
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeWeatherCache(now: number, data: WeatherInfo): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify({
      savedAt: now,
      day: shanghaiDay(now),
      data,
    }));
  } catch {
    // 存储不可用时忽略，下次重新请求
  }
}

interface IpLocation {
  lat: number;
  lon: number;
  city: string | null;
}

async function fetchIpWho(): Promise<IpLocation | null> {
  const data = (await requestJson('https://ipwho.is/')) as {
    success?: unknown;
    latitude?: unknown;
    longitude?: unknown;
    city?: unknown;
  } | null;
  if (!data || data.success === false) return null;
  if (typeof data.latitude !== 'number' || typeof data.longitude !== 'number') return null;
  return {
    lat: data.latitude,
    lon: data.longitude,
    city: typeof data.city === 'string' && data.city.trim() ? data.city.trim() : null,
  };
}

async function fetchIpinfo(): Promise<IpLocation | null> {
  const data = (await requestJson('https://ipinfo.io/json')) as {
    city?: unknown;
    loc?: unknown;
  } | null;
  if (!data || typeof data.loc !== 'string') return null;
  const [latText, lonText] = data.loc.split(',');
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    lat,
    lon,
    city: typeof data.city === 'string' && data.city.trim() ? data.city.trim() : null,
  };
}

async function ipLocation(): Promise<IpLocation | null> {
  return (await fetchIpWho()) ?? (await fetchIpinfo());
}

async function reverseCity(lat: number, lon: number): Promise<string | null> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    localityLanguage: 'zh',
  });
  const data = (await requestJson(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`)) as {
    city?: unknown;
    locality?: unknown;
    principalSubdivision?: unknown;
  } | null;
  if (!data) return null;
  for (const value of [data.city, data.locality, data.principalSubdivision]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function parseHours(data: unknown): WeatherHour[] {
  const hourly = data as {
    time?: unknown;
    temperature_2m?: unknown;
    weather_code?: unknown;
  } | null;
  if (
    !hourly
    || !Array.isArray(hourly.time)
    || !Array.isArray(hourly.temperature_2m)
    || !Array.isArray(hourly.weather_code)
  ) {
    return [];
  }
  const hours: WeatherHour[] = [];
  for (let index = 0; index < hourly.time.length; index += 1) {
    const time = hourly.time[index];
    const temp = hourly.temperature_2m[index];
    const code = hourly.weather_code[index];
    if (typeof time === 'string' && typeof temp === 'number' && typeof code === 'number') {
      hours.push({ time, temp, code });
    }
  }
  return hours;
}

function parseDays(data: unknown): WeatherDay[] {
  const daily = data as {
    time?: unknown;
    weather_code?: unknown;
    temperature_2m_min?: unknown;
    temperature_2m_max?: unknown;
  } | null;
  if (
    !daily
    || !Array.isArray(daily.time)
    || !Array.isArray(daily.weather_code)
    || !Array.isArray(daily.temperature_2m_min)
    || !Array.isArray(daily.temperature_2m_max)
  ) {
    return [];
  }
  const days: WeatherDay[] = [];
  for (let index = 0; index < daily.time.length; index += 1) {
    const date = daily.time[index];
    const code = daily.weather_code[index];
    const min = daily.temperature_2m_min[index];
    const max = daily.temperature_2m_max[index];
    if (typeof date === 'string' && typeof code === 'number' && typeof min === 'number' && typeof max === 'number') {
      days.push({ date, code, min, max });
    }
  }
  return days;
}

async function fetchWeather(lat: number, lon: number): Promise<{
  min: number;
  max: number;
  code: number;
  hourly: WeatherHour[];
  daily: WeatherDay[];
} | null> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: 'temperature_2m,weather_code',
    daily: 'weather_code,temperature_2m_min,temperature_2m_max',
    timezone: 'auto',
    forecast_days: '7',
  });
  const data = (await requestJson(`https://api.open-meteo.com/v1/forecast?${params}`)) as {
    hourly?: unknown;
    daily?: unknown;
  } | null;
  if (!data) return null;
  const days = parseDays(data.daily);
  const today = days[0];
  if (!today) return null;
  return {
    min: today.min,
    max: today.max,
    code: today.code,
    hourly: parseHours(data.hourly),
    daily: days,
  };
}

export async function loadWeather(now = Date.now()): Promise<WeatherInfo | null> {
  const cachedWeather = readWeatherCache(now);
  if (cachedWeather) return cachedWeather;
  let geo = readGeoCache(now);
  if (!geo) {
    const location = await ipLocation();
    if (!location) return null;
    const city = await reverseCity(location.lat, location.lon);
    geo = {
      lat: location.lat,
      lon: location.lon,
      city: city ?? location.city,
      savedAt: now,
    };
    writeGeoCache(geo);
  }
  const weather = await fetchWeather(geo.lat, geo.lon);
  if (!weather) return null;
  const info: WeatherInfo = {
    city: geo.city ?? '当前位置',
    label: describeWeather(weather.code),
    min: weather.min,
    max: weather.max,
    hourly: weather.hourly,
    daily: weather.daily,
  };
  writeWeatherCache(now, info);
  return info;
}
