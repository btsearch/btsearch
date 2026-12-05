import type { GpsFormat } from "@/hooks/usePreferences";

export function formatCoordinates(lat: number, lng: number, format: GpsFormat): string {
  if (format === "dms") {
    return `${toDms(lat, "lat")} ${toDms(lng, "lng")}`;
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatCoordinate(value: number, axis: "lat" | "lng", format: GpsFormat): string {
  return format === "dms" ? toDms(value, axis) : value.toFixed(5);
}

function toDms(decimal: number, axis: "lat" | "lng"): string {
  const tenthsOfSecond = Math.round(Math.abs(decimal) * 36000);
  const degrees = Math.floor(tenthsOfSecond / 36000);
  const minutes = Math.floor((tenthsOfSecond % 36000) / 600);
  const seconds = ((tenthsOfSecond % 600) / 10).toFixed(1);

  const direction = axis === "lat" ? (decimal >= 0 ? "N" : "S") : decimal >= 0 ? "E" : "W";

  return `${degrees}°${minutes}'${seconds}"${direction}`;
}
