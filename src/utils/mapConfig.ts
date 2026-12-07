import { Alert, Linking, Platform } from 'react-native';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import type { MapLatLng, MapProviderId } from '../components/map/map.types';

/**
 * Default OpenFreeMap styles (OpenStreetMap vector tiles via OpenMapTiles schema;
 * verified global & India street-level coverage without unrestricted OSM PNG scraping).
 */
export const DEFAULT_MAPLIBRE_LIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const DEFAULT_MAPLIBRE_DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
export const DEFAULT_WEB_RASTER_TILE_URL =
  'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';
export const DEFAULT_MAP_ATTRIBUTION =
  '© OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors';

const RESTRICTED_PUBLIC_OSM_TILE_HOSTS = [
  'tile.openstreetmap.org',
  'a.tile.openstreetmap.org',
  'b.tile.openstreetmap.org',
  'c.tile.openstreetmap.org',
  'tile.openstreetmap.de',
];

export function isValidMapCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    Math.abs(lng) <= 180
  );
}

/**
 * Global kill-switch disabling all native map renderers (e.g. headless test environments).
 */
export function areNativeMapsDisabled(): boolean {
  return process.env.EXPO_PUBLIC_DISABLE_NATIVE_MAPS === 'true';
}

/**
 * Checks whether Google Maps SDK (Android) lacks a valid API key.
 */
export function isGoogleMapsDisabled(): boolean {
  if (areNativeMapsDisabled()) return true;

  const key =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || process.env.EXPO_PUBLIC_FIREBASE_API_KEY;

  if (
    Platform.OS === 'android' &&
    (!key ||
      key === '' ||
      key.startsWith('YOUR_') ||
      key.includes('A1...') ||
      key.startsWith('AIzaSyA1'))
  ) {
    return true;
  }

  return false;
}

/**
 * Backward-compatible helper indicating native maps (or Google Maps SDK) are disabled.
 */
export function isNativeMapDisabled(): boolean {
  if (areNativeMapsDisabled()) return true;
  if (resolveMapProvider() === 'google') {
    return isGoogleMapsDisabled();
  }
  return false;
}

/**
 * Resolve the active map renderer provider.
 * Defaults to MapLibre React Native; preserves Google Maps adapter for future switching.
 */
export function resolveMapProvider(override?: MapProviderId): MapProviderId {
  if (override === 'google') {
    return isGoogleMapsDisabled() ? 'maplibre' : 'google';
  }
  if (override === 'maplibre') {
    return 'maplibre';
  }
  const configured = String(process.env.EXPO_PUBLIC_MAP_PROVIDER || '')
    .trim()
    .toLowerCase();
  if (configured === 'google' && !isGoogleMapsDisabled()) {
    return 'google';
  }
  return 'maplibre';
}

/**
 * Guard against using public OpenStreetMap raster tile servers (`tile.openstreetmap.org`)
 * as an unrestricted production or offline-download tile source.
 */
export function isRestrictedPublicOsmTileUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.replace(/\{[zxy]\}/g, '0'));
    const host = parsed.hostname.toLowerCase();
    return RESTRICTED_PUBLIC_OSM_TILE_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`),
    );
  } catch {
    return RESTRICTED_PUBLIC_OSM_TILE_HOSTS.some((blocked) =>
      url.toLowerCase().includes(blocked),
    );
  }
}

export function isOfflineTileDownloadAllowed(url: string | null | undefined): boolean {
  if (!url) return false;
  if (isRestrictedPublicOsmTileUrl(url)) return false;
  return url.startsWith('https://');
}

export function getMapAttributionText(): string {
  const custom = process.env.EXPO_PUBLIC_MAP_ATTRIBUTION?.trim();
  if (!custom) return DEFAULT_MAP_ATTRIBUTION;
  return custom.toLowerCase().includes('openstreetmap')
    ? custom
    : `${custom} · © OpenStreetMap contributors`;
}

export function resolveRasterTileFallbackConfig(): {
  tileUrl: string;
  cspOrigin: string;
  attribution: string;
} {
  const custom = process.env.EXPO_PUBLIC_MAP_RASTER_TILE_URL?.trim();
  const tileUrl =
    custom && custom.startsWith('https://') && !isRestrictedPublicOsmTileUrl(custom)
      ? custom
      : DEFAULT_WEB_RASTER_TILE_URL;

  let cspOrigin = 'https://*.basemaps.cartocdn.com';
  try {
    const host = new URL(tileUrl.replace('{s}', 'a').replace(/\{[zxy]\}/g, '0')).hostname;
    cspOrigin = tileUrl.includes('{s}') ? `https://*.${host.split('.').slice(1).join('.')}` : `https://${host}`;
  } catch {
    // Keep Carto default origin
  }

  return {
    tileUrl,
    cspOrigin,
    attribution:
      tileUrl === DEFAULT_WEB_RASTER_TILE_URL
        ? '© OpenStreetMap contributors · © CARTO'
        : getMapAttributionText(),
  };
}

export function resolveMapLibreStyle(isDark = false): string | StyleSpecification {
  const customRaster = process.env.EXPO_PUBLIC_MAP_RASTER_TILE_URL?.trim();
  if (customRaster && !isRestrictedPublicOsmTileUrl(customRaster) && customRaster.startsWith('https://')) {
    return {
      version: 8,
      sources: {
        'custom-raster': {
          type: 'raster',
          tiles: [customRaster],
          tileSize: 256,
          maxzoom: 19,
          attribution: getMapAttributionText(),
        },
      },
      layers: [
        {
          id: 'custom-raster-layer',
          type: 'raster',
          source: 'custom-raster',
          minzoom: 0,
          maxzoom: 22,
        },
      ],
    };
  }

  const envUrl = (
    isDark
      ? process.env.EXPO_PUBLIC_MAP_DARK_STYLE_URL || process.env.EXPO_PUBLIC_MAP_STYLE_URL
      : process.env.EXPO_PUBLIC_MAP_STYLE_URL
  )?.trim();

  if (envUrl && envUrl.startsWith('https://') && !isRestrictedPublicOsmTileUrl(envUrl)) {
    return envUrl;
  }

  return isDark ? DEFAULT_MAPLIBRE_DARK_STYLE_URL : DEFAULT_MAPLIBRE_LIGHT_STYLE_URL;
}

/**
 * Generates a provider-neutral GeoJSON Polygon ring representing a geodesic
 * Safe Zone circle centered at `center` with `radiusMeters`.
 */
export function createCirclePolygonGeoJSON(
  center: MapLatLng,
  radiusMeters: number,
  steps = 64,
): [number, number][] {
  const earthRadiusM = 6_371_000;
  const latRad = (center.latitude * Math.PI) / 180;
  const lngRad = (center.longitude * Math.PI) / 180;
  const angularDistance = Math.max(1, radiusMeters) / earthRadiusM;

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i / steps) * 2 * Math.PI;
    const destLat = Math.asin(
      Math.sin(latRad) * Math.cos(angularDistance) +
        Math.cos(latRad) * Math.sin(angularDistance) * Math.cos(bearing),
    );
    const destLng =
      lngRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latRad),
        Math.cos(angularDistance) - Math.sin(latRad) * Math.sin(destLat),
      );

    ring.push([(destLng * 180) / Math.PI, (destLat * 180) / Math.PI]);
  }
  return ring;
}

/**
 * Builds an external Google Maps URL containing ONLY sanitized numeric coordinates.
 * Never transmits patient names, medical details, notes, or account identifiers.
 */
export function buildExternalMapUrl(
  coords: MapLatLng,
  mode: 'view' | 'directions' = 'view',
): string | null {
  if (!isValidMapCoord(coords?.latitude, coords?.longitude)) {
    return null;
  }
  const lat = Number(coords.latitude).toFixed(6);
  const lng = Number(coords.longitude).toFixed(6);
  if (mode === 'directions') {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export async function openExternalMapNavigation(
  coords: MapLatLng,
  mode: 'view' | 'directions' = 'directions',
): Promise<boolean> {
  const url = buildExternalMapUrl(coords, mode);
  if (!url) {
    Alert.alert('Map unavailable', 'No valid coordinates are available.');
    return false;
  }
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    Alert.alert('Map unavailable', 'Could not open external map navigation.');
    return false;
  }
}
