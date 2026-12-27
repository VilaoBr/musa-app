/**
 * Clima atual via Open-Meteo (sem chave) + localização aproximada (expo-location).
 * Envia para a Musa: temperatura, se é noite e o tipo de tempo.
 */
import * as Location from "expo-location";

export type WeatherNow = { temp: number | null; night: boolean; weather: string; hour: number };

const CODES: Record<number, string> = {
  0: "ceu limpo", 1: "quase limpo", 2: "parcialmente nublado", 3: "nublado",
  45: "com neblina", 48: "neblina gelada",
  51: "garoa", 53: "garoa", 55: "garoa forte",
  61: "chuva", 63: "chuva", 65: "chuva forte",
  71: "neve", 73: "neve", 75: "neve forte", 77: "neve",
  80: "pancadas de chuva", 81: "pancadas de chuva", 82: "tempestade",
  85: "nevasca", 86: "nevasca", 95: "tempestade", 96: "tempestade com granizo", 99: "tempestade com granizo",
};

function localWeather(): WeatherNow {
  const d = new Date();
  const h = d.getHours();
  return { temp: null, night: h >= 19 || h < 6, weather: "", hour: h };
}

export async function getWeather(useLocation: boolean): Promise<WeatherNow> {
  if (!useLocation) return localWeather();
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") return localWeather();
    const pos = await Location.getLastKnownPositionAsync({ maxAge: 1000 * 60 * 30 })
      ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${pos.coords.latitude.toFixed(3)}&longitude=${pos.coords.longitude.toFixed(3)}&current=temperature_2m,is_day,weather_code&timezone=auto`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return localWeather();
    const data = await res.json();
    const cur = data?.current ?? {};
    const temp = typeof cur.temperature_2m === "number" ? cur.temperature_2m : null;
    return {
      temp,
      night: cur.is_day === 0,
      weather: CODES[cur.weather_code as number] ?? "",
      hour: new Date().getHours(),
    };
  } catch {
    return localWeather();
  }
}
