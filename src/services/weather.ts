import type { Weather } from '../types';

const CODES: [number, string][] = [
  [0, 'Clear'],
  [3, 'Cloudy'],
  [48, 'Fog'],
  [57, 'Drizzle'],
  [67, 'Rain'],
  [77, 'Snow'],
  [82, 'Showers'],
  [86, 'Snow showers'],
  [99, 'Thunderstorm'],
];

function describe(code: number): string {
  return CODES.find(([max]) => code <= max)?.[1] ?? 'Mixed';
}

function position(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000, maximumAge: 6 * 3600_000 }),
  );
}

/** Today's forecast from Open-Meteo (free, no API key). Returns undefined if unavailable. */
export async function fetchWeather(): Promise<Weather | undefined> {
  try {
    if (!navigator.geolocation) return undefined;
    const { coords } = await position();
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: coords.latitude.toFixed(2),
      longitude: coords.longitude.toFixed(2),
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
      timezone: 'auto',
      forecast_days: '1',
    }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return undefined;
    const d = (await res.json()).daily;
    return {
      tMin: Math.round(d.temperature_2m_min[0]),
      tMax: Math.round(d.temperature_2m_max[0]),
      rainChance: d.precipitation_probability_max[0] ?? 0,
      summary: describe(d.weather_code[0] ?? 0),
    };
  } catch {
    return undefined;
  }
}
