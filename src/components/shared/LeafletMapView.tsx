import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { MapFallback } from './MapFallback';
import { resolveRasterTileFallbackConfig } from '../../utils/mapConfig';
import i18n from '../../i18n';

const LEAFLET_CSS_INTEGRITY = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const LEAFLET_JS_INTEGRITY = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';

function isValidCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    Math.abs(lng) <= 180
  );
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => {
    switch (c) {
      case '<': return '\\u003c';
      case '>': return '\\u003e';
      case '&': return '\\u0026';
      case '\u2028': return '\\u2028';
      case '\u2029': return '\\u2029';
      default: return c;
    }
  });
}

export interface LeafletZone {
  id: string;
  name: string;
  center: { latitude: number; longitude: number };
  radius: number; // in meters
  boundaryType?: 'soft' | 'hard';
  color?: string;
}

export interface LeafletMember {
  id: string;
  name: string;
  role: 'PATIENT' | 'CAREGIVER' | 'FAMILY';
  coords: { latitude: number; longitude: number };
  status?: string;
  subLabel?: string;
}

export interface LeafletMapViewProps {
  center: { latitude: number; longitude: number };
  zoom?: number;
  zones?: LeafletZone[];
  members?: LeafletMember[];
  trail?: Array<{ latitude: number; longitude: number }>;
  trailColor?: string;
  isBreach?: boolean;
  interactive?: boolean;
  draggablePin?: boolean;
  onLocationChange?: (coords: { latitude: number; longitude: number }) => void;
  style?: any;
}

export const LeafletMapView: React.FC<LeafletMapViewProps> = ({
  center,
  zoom = 15,
  zones = [],
  members = [],
  trail = [],
  trailColor,
  isBreach = false,
  interactive = true,
  draggablePin = false,
  onLocationChange,
  style,
}) => {
  const webViewRef = useRef<WebView>(null);
  const [mapFailed, setMapFailed] = useState(false);

  const centerValid = isValidCoord(center?.latitude, center?.longitude);

  useEffect(() => {
    setMapFailed(false);
  }, [center?.latitude, center?.longitude]);

  if (!centerValid || mapFailed) {
    return (
      <View style={[styles.container, style]}>
        <MapFallback
          latitude={centerValid ? center.latitude : undefined}
          longitude={centerValid ? center.longitude : undefined}
        />
      </View>
    );
  }

  const validZones = zones.filter(
    (z) =>
      z &&
      isValidCoord(z.center?.latitude, z.center?.longitude) &&
      typeof z.radius === 'number' &&
      Number.isFinite(z.radius) &&
      z.radius > 0,
  );
  const validMembers = members.filter((m) => m && isValidCoord(m.coords?.latitude, m.coords?.longitude));
  const validTrail = Array.isArray(trail)
    ? trail.filter((pt) => pt && isValidCoord(pt.latitude, pt.longitude))
    : [];

  const zonesJson = safeJson(validZones);
  const membersJson = safeJson(validMembers);
  const trailJson = safeJson(validTrail);
  const trailColorJson = safeJson(trailColor || (isBreach ? '#DC2626' : '#0E7A67'));
  const centerJson = safeJson(center);
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 15;
  const rasterCfg = resolveRasterTileFallbackConfig();
  const tileUrlJson = safeJson(rasterCfg.tileUrl);
  const tileAttrJson = safeJson(rasterCfg.attribution);
  const memberFallbackJson = safeJson(i18n.t('caregiver:careCircleScreen.memberFallback'));
  const coordsPrefixJson = safeJson(i18n.t('safety:safeZones.coordsPrefix', { defaultValue: 'Coords:' }));
  const safeZoneCenterJson = safeJson(i18n.t('safety:safeZones.centerPinLabel', { defaultValue: 'Safe Zone Center' }));

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src ${rasterCfg.cspOrigin} data: blob:;" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="${LEAFLET_CSS_INTEGRITY}" crossorigin="anonymous" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="${LEAFLET_JS_INTEGRITY}" crossorigin="anonymous"></script>
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #E8ECE9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .custom-avatar-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .marker-bubble {
      width: 38px;
      height: 38px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: 700;
      font-size: 13px;
      box-shadow: 0 4px 10px rgba(0,0,0,0.3);
      border: 2.5px solid #FFFFFF;
      position: relative;
    }
    .marker-label {
      background: rgba(25, 30, 28, 0.88);
      color: #FFFFFF;
      padding: 3px 8px;
      border-radius: 12px;
      font-size: 10.5px;
      font-weight: 600;
      margin-top: 3px;
      white-space: nowrap;
      box-shadow: 0 2px 5px rgba(0,0,0,0.25);
    }
    .patient-bubble {
      background: ${isBreach ? '#DC2626' : '#0E7A67'};
      animation: ${isBreach ? 'pulse-red 1.2s infinite' : 'pulse-green 2s infinite'};
    }
    .caregiver-bubble {
      background: #7C3AED;
    }
    .family-bubble {
      background: #2563EB;
    }
    @keyframes pulse-green {
      0% { box-shadow: 0 0 0 0 rgba(14, 122, 103, 0.7); }
      70% { box-shadow: 0 0 0 14px rgba(14, 122, 103, 0); }
      100% { box-shadow: 0 0 0 0 rgba(14, 122, 103, 0); }
    }
    @keyframes pulse-red {
      0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.8); }
      70% { box-shadow: 0 0 0 18px rgba(220, 38, 38, 0); }
      100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0); }
    }
    .leaflet-control-attribution {
      font-size: 8px !important;
      opacity: 0.6;
    }
    .zone-label-tag {
      background: white;
      border: 1.5px solid #0E7A67;
      border-radius: 10px;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 700;
      color: #0E7A67;
      box-shadow: 0 2px 4px rgba(0,0,0,0.15);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    function reportMapError() {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MAP_ERROR' }));
      }
    }
    if (typeof L === 'undefined') {
      reportMapError();
    } else {
      const center = ${centerJson};
      const zones = ${zonesJson};
      const members = ${membersJson};
      const trail = ${trailJson};
      const trailColor = ${trailColorJson};
      const isBreach = ${isBreach ? 'true' : 'false'};
      const interactive = ${interactive ? 'true' : 'false'};
      const draggablePin = ${draggablePin ? 'true' : 'false'};

      if (Array.isArray(trail) && trail.length >= 2) {
        L.polyline(
          trail.map(function(pt) { return [pt.latitude, pt.longitude]; }),
          { color: trailColor, weight: 3.5, opacity: 0.85, dashArray: '6, 5' }
        ).addTo(map);
      }

      function esc(val) {
        return String(val == null ? '' : val)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }
      function safeColor(val, fallback) {
        return typeof val === 'string' && /^#[0-9A-Fa-f]{3,8}$/.test(val.trim()) ? val.trim() : fallback;
      }

      const map = L.map('map', {
        center: [center.latitude, center.longitude],
        zoom: ${safeZoom},
        zoomControl: interactive,
        dragging: interactive,
        touchZoom: interactive,
        scrollWheelZoom: interactive,
        doubleClickZoom: interactive
      });

      // Configurable raster tile layer (avoids unrestricted public OSM PNG servers)
      L.tileLayer(${tileUrlJson}, {
        maxZoom: 19,
        attribution: ${tileAttrJson}
      }).addTo(map);

      // Draw Geofence Zones
      zones.forEach(function(z) {
        const isHard = z.boundaryType === 'hard';
        const color = safeColor(z.color, isHard ? '#C93B2B' : '#0E7A67');
        L.circle([z.center.latitude, z.center.longitude], {
          color: color,
          fillColor: color,
          fillOpacity: 0.16,
          weight: 2.5,
          dashArray: isHard ? '6, 6' : null,
          radius: z.radius
        }).addTo(map);

        // Label at north edge of circle
        const latOffset = (z.radius / 111300) * 0.95;
        const labelIcon = L.divIcon({
          className: 'zone-label-wrap',
          html: '<div class="zone-label-tag" style="border-color:' + color + '; color:' + color + ';">🛡️ ' + esc(z.name) + ' (' + Number(z.radius) + 'm)</div>',
          iconAnchor: [50, 10]
        });
        L.marker([z.center.latitude + latOffset, z.center.longitude], { icon: labelIcon, interactive: false }).addTo(map);
      });

      // Draw Members (Patient, Caregiver, Family Members)
      members.forEach(function(m) {
        let bubbleClass = 'family-bubble';
        let iconSymbol = 'F';
        if (m.role === 'PATIENT') {
          bubbleClass = 'patient-bubble';
          iconSymbol = isBreach ? '⚠️' : 'P';
        } else if (m.role === 'CAREGIVER') {
          bubbleClass = 'caregiver-bubble';
          iconSymbol = '🩺';
        } else {
          iconSymbol = '❤️';
        }

        const safeName = String(m.name || ${memberFallbackJson});
        const initials = safeName.split(' ').map(function(s){ return s[0] || ''; }).slice(0, 2).join('');
        const displayLabel = esc(safeName) + (m.subLabel ? ' (' + esc(m.subLabel) + ')' : '');

        const customIcon = L.divIcon({
          className: 'custom-avatar-marker',
          html: '<div class="marker-bubble ' + bubbleClass + '">' + esc(iconSymbol.length === 1 ? initials : iconSymbol) + '</div>' +
                '<div class="marker-label">' + displayLabel + '</div>',
          iconSize: [60, 56],
          iconAnchor: [30, 28]
        });

        const marker = L.marker([m.coords.latitude, m.coords.longitude], {
          icon: customIcon
        }).addTo(map);

        marker.bindPopup('<b>' + esc(safeName) + '</b><br>' + esc(m.status || m.role) + '<br>' + esc(${coordsPrefixJson}) + ' ' + Number(m.coords.latitude).toFixed(4) + ', ' + Number(m.coords.longitude).toFixed(4));
      });

      // Draggable Pin for Safe Zone Editor
      if (draggablePin) {
        const pinIcon = L.divIcon({
          className: 'custom-avatar-marker',
          html: '<div class="marker-bubble patient-bubble" style="background:#0E7A67;">📍</div><div class="marker-label">' + esc(${safeZoneCenterJson}) + '</div>',
          iconSize: [50, 50],
          iconAnchor: [25, 25]
        });
        const pinMarker = L.marker([center.latitude, center.longitude], {
          draggable: true,
          icon: pinIcon
        }).addTo(map);

        pinMarker.on('dragend', function(e) {
          const pos = e.target.getLatLng();
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'LOCATION_CHANGED',
              latitude: pos.lat,
              longitude: pos.lng
            }));
          }
        });

        map.on('click', function(e) {
          pinMarker.setLatLng(e.latlng);
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'LOCATION_CHANGED',
              latitude: e.latlng.lat,
              longitude: e.latlng.lng
            }));
          }
        });
      }
    }
  </script>
</body>
</html>
  `;

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webViewRef}
        originWhitelist={['about:blank', 'data:']}
        source={{ html: htmlContent }}
        style={styles.webView}
        javaScriptEnabled={true}
        domStorageEnabled={false}
        geolocationEnabled={false}
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) => req.url === 'about:blank' || req.url.startsWith('data:text/html')}
        onError={() => setMapFailed(true)}
        onHttpError={() => setMapFailed(true)}
        scalesPageToFit={false}
        startInLoadingState={true}
        renderLoading={() => (
          <View style={styles.loader}>
            <ActivityIndicator size="small" color="#0E7A67" />
          </View>
        )}
        onMessage={(event) => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data?.type === 'MAP_ERROR') {
              setMapFailed(true);
              return;
            }
            if (
              draggablePin &&
              data?.type === 'LOCATION_CHANGED' &&
              onLocationChange &&
              isValidCoord(data.latitude, data.longitude)
            ) {
              onLocationChange({ latitude: data.latitude, longitude: data.longitude });
            }
          } catch {
            // ignore malformed bridge payloads
          }
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E8ECE9',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loader: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8ECE9',
  },
});
export default LeafletMapView;
