import type { Photo } from "./types";

/** Human-readable coordinates used when a photo has GPS but no place label. */
export function formatPhotoCoordinates(gps: { lat: number; lon: number }): string {
  const north = gps.lat >= 0 ? "N" : "S";
  const east = gps.lon >= 0 ? "E" : "W";
  return `${Math.abs(gps.lat).toFixed(4)}° ${north}, ${Math.abs(gps.lon).toFixed(4)}° ${east}`;
}

/**
 * The public identity of a photo is its place, not its internal title.
 * Falls back to formatted GPS when the admin has not entered a label.
 */
export function photoPlaceText(photo: Photo): string | null {
  const label = photo.locationLabel?.trim();
  if (label) return label;
  return photo.gps ? formatPhotoCoordinates(photo.gps) : null;
}
