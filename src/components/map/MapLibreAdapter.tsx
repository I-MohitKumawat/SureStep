import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, type NativeSyntheticEvent } from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  ViewAnnotation,
  type CameraRef,
  type PressEvent,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { useTheme } from '../../theme/ThemeContext';
import {
  createCirclePolygonGeoJSON,
  getMapAttributionText,
  isValidMapCoord,
  resolveMapLibreStyle,
} from '../../utils/mapConfig';
import { LeafletMapView } from '../shared/LeafletMapView';
import { MapFallback } from '../shared/MapFallback';
import { MemberMarkerContent } from '../shared/MemberMarkerContent';
import type { SureStepMapViewProps } from './map.types';
import i18n from '../../i18n';

function safeHexColor(val: string | undefined, fallback: string): string {
  return typeof val === 'string' && /^#[0-9A-Fa-f]{3,8}$/.test(val.trim())
    ? val.trim()
    : fallback;
}

export const MapLibreAdapter: React.FC<SureStepMapViewProps> = ({
  center,
  zoom = 15,
  zones = [],
  members = [],
  trail = [],
  trailColor,
  isBreach = false,
  interactive = true,
  draggablePin = false,
  hasSelectedCenter = true,
  cameraResetKey,
  fallbackPatientName = 'Patient',
  onLocationChange,
  onCameraChange,
  onMapReady,
  onMapError,
  style,
}) => {
  const { mode } = useTheme();
  const isDark = mode === 'dark';
  const cameraRef = useRef<CameraRef>(null);
  const lastCameraResetKeyRef = useRef<string | number | undefined>(cameraResetKey);
  const [mapFailed, setMapFailed] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const centerValid = isValidMapCoord(center?.latitude, center?.longitude);
  const safeZoom = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 15;

  const validZones = useMemo(
    () =>
      zones.filter(
        (z) =>
          z &&
          isValidMapCoord(z.center?.latitude, z.center?.longitude) &&
          typeof z.radius === 'number' &&
          Number.isFinite(z.radius) &&
          z.radius > 0,
      ),
    [zones],
  );

  const validMembers = useMemo(
    () => members.filter((m) => m && isValidMapCoord(m.coords?.latitude, m.coords?.longitude)),
    [members],
  );

  useEffect(() => {
    setMapFailed(false);
  }, [centerValid, cameraResetKey]);

  // Move camera only when explicitly requested via cameraResetKey (never on routine telemetry ticks).
  useEffect(() => {
    if (!centerValid) return;
    if (cameraResetKey === undefined || cameraResetKey === lastCameraResetKeyRef.current) {
      return;
    }
    lastCameraResetKeyRef.current = cameraResetKey;
    try {
      cameraRef.current?.easeTo({
        center: [center.longitude, center.latitude],
        zoom: safeZoom,
        duration: 350,
      });
    } catch {
      // Camera might not be attached during unmount
    }
  }, [centerValid, cameraResetKey, center?.latitude, center?.longitude, safeZoom]);

  const zonesGeoJSON = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: validZones.map((z) => {
        const isHard = z.boundaryType === 'hard';
        const defaultColor = isBreach || isHard ? '#C93B2B' : '#0E7A67';
        const color = safeHexColor(z.color, defaultColor);
        return {
          type: 'Feature',
          id: z.id,
          properties: {
            id: z.id,
            name: z.name,
            color,
            isHard,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [createCirclePolygonGeoJSON(z.center, z.radius)],
          },
        };
      }),
    }),
    [validZones, isBreach],
  );

  const validTrail = useMemo(
    () => (Array.isArray(trail) ? trail.filter((pt) => pt && isValidMapCoord(pt.latitude, pt.longitude)) : []),
    [trail],
  );
  const resolvedTrailColor = safeHexColor(trailColor, isBreach ? '#DC2626' : '#0E7A67');
  const trailGeoJSON = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features:
        validTrail.length >= 2
          ? [
              {
                type: 'Feature',
                properties: { color: resolvedTrailColor },
                geometry: {
                  type: 'LineString',
                  coordinates: validTrail.map((pt) => [pt.longitude, pt.latitude]),
                },
              },
            ]
          : [],
    }),
    [validTrail, resolvedTrailColor],
  );

  const mapStyle = useMemo(() => resolveMapLibreStyle(isDark), [isDark]);
  const attributionText = useMemo(() => getMapAttributionText(), []);

  if (!centerValid || mapFailed) {
    return (
      <View style={[styles.container, style]}>
        <MapFallback
          latitude={centerValid ? center.latitude : undefined}
          longitude={centerValid ? center.longitude : undefined}
          patientName={fallbackPatientName}
        />
      </View>
    );
  }

  // @maplibre/maplibre-react-native is native iOS/Android; Web falls back to LeafletMapView.
  if (Platform.OS === 'web') {
    return (
      <LeafletMapView
        center={center}
        zoom={safeZoom}
        zones={validZones}
        members={validMembers}
        trail={validTrail}
        trailColor={resolvedTrailColor}
        isBreach={isBreach}
        interactive={interactive}
        draggablePin={draggablePin}
        onLocationChange={onLocationChange}
        style={style}
      />
    );
  }

  const handleMapPress = (event: NativeSyntheticEvent<PressEvent>) => {
    setSelectedMemberId(null);
    if (!draggablePin || !onLocationChange) return;
    const lngLat = event.nativeEvent?.lngLat;
    if (!Array.isArray(lngLat) || lngLat.length < 2) return;
    const [longitude, latitude] = lngLat;
    if (isValidMapCoord(latitude, longitude)) {
      onLocationChange({ latitude, longitude });
    }
  };

  const handleRegionDidChange = (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    if (!onCameraChange) return;
    const vs = event.nativeEvent;
    if (!vs?.center || !isValidMapCoord(vs.center[1], vs.center[0])) return;
    onCameraChange({
      center: { latitude: vs.center[1], longitude: vs.center[0] },
      zoom: vs.zoom,
      bearing: vs.bearing,
      pitch: vs.pitch,
    });
  };

  const selectedMember = selectedMemberId
    ? validMembers.find((m) => m.id === selectedMemberId) ?? null
    : null;

  return (
    <View style={[styles.container, style]}>
      <MapLibreMap
        style={StyleSheet.absoluteFillObject}
        mapStyle={mapStyle}
        dragPan={interactive}
        touchZoom={interactive}
        doubleTapZoom={interactive}
        doubleTapHoldZoom={interactive}
        touchRotate={false}
        touchPitch={false}
        compass={false}
        attribution
        attributionPosition={{ bottom: 6, right: 6 }}
        onPress={handleMapPress}
        onRegionDidChange={handleRegionDidChange}
        onDidFinishLoadingMap={() => onMapReady?.()}
        onDidFailLoadingMap={() => {
          setMapFailed(true);
          onMapError?.();
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: [center.longitude, center.latitude],
            zoom: safeZoom,
          }}
        />

        {validTrail.length >= 2 && (
          <GeoJSONSource id="surestep-patient-trail" data={trailGeoJSON}>
            <Layer
              id="surestep-patient-trail-line"
              type="line"
              paint={{
                'line-color': resolvedTrailColor,
                'line-width': 3.5,
                'line-opacity': 0.85,
                'line-dasharray': [2, 1.5],
              }}
            />
          </GeoJSONSource>
        )}

        {validZones.length > 0 && (
          <GeoJSONSource id="surestep-safe-zones" data={zonesGeoJSON}>
            <Layer
              id="surestep-zones-fill"
              type="fill"
              paint={{
                'fill-color': ['get', 'color'],
                'fill-opacity': 0.16,
              }}
            />
            <Layer
              id="surestep-zones-line-soft"
              type="line"
              filter={['!=', ['get', 'isHard'], true]}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': 2.5,
              }}
            />
            <Layer
              id="surestep-zones-line-hard"
              type="line"
              filter={['==', ['get', 'isHard'], true]}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': 2.5,
                'line-dasharray': [6, 6],
              }}
            />
          </GeoJSONSource>
        )}

        {validZones.map((z) => {
          const isHard = z.boundaryType === 'hard';
          const color = safeHexColor(z.color, isHard ? '#C93B2B' : '#0E7A67');
          const latOffset = (z.radius / 111300) * 0.95;
          return (
            <Marker
              key={`zone-label-${z.id}`}
              id={`zone-label-${z.id}`}
              lngLat={[z.center.longitude, z.center.latitude + latOffset]}
              anchor="center"
            >
              <View style={[styles.zoneLabelTag, { borderColor: color }]}>
                <Text style={[styles.zoneLabelText, { color }]} numberOfLines={1}>
                  {z.name} ({Math.round(z.radius)}m)
                </Text>
              </View>
            </Marker>
          );
        })}

        {validMembers.map((m) => (
          <Marker
            key={`member-${m.id}`}
            id={`member-${m.id}`}
            lngLat={[m.coords.longitude, m.coords.latitude]}
            anchor="bottom"
            onPress={() =>
              setSelectedMemberId((prev) => (prev === m.id ? null : m.id))
            }
          >
            <View style={styles.memberWrap}>
              <MemberMarkerContent name={m.name} role={m.role} photoUrl={m.photoUrl ?? null} />
              <View style={styles.memberLabelPill}>
                <Text style={styles.memberLabelText} numberOfLines={1}>
                  {m.name}
                  {m.subLabel ? ` (${m.subLabel})` : ''}
                </Text>
              </View>
            </View>
          </Marker>
        ))}

        {draggablePin && hasSelectedCenter && (
          <ViewAnnotation
            id="surestep-zone-center-pin"
            lngLat={[center.longitude, center.latitude]}
            draggable
            anchor="bottom"
            onDragEnd={(event) => {
              const lngLat = event.nativeEvent?.lngLat;
              if (!Array.isArray(lngLat) || lngLat.length < 2) return;
              const [longitude, latitude] = lngLat;
              if (isValidMapCoord(latitude, longitude) && onLocationChange) {
                onLocationChange({ latitude, longitude });
              }
            }}
          >
            <View style={styles.dragPinWrap}>
              <View style={styles.dragPinCircle}>
                <Text style={styles.dragPinIcon}>📍</Text>
              </View>
              <View style={styles.memberLabelPill}>
                <Text style={styles.memberLabelText}>{i18n.t('safety:safeZones.centerPinLabel', { defaultValue: 'Safe Zone Center' })}</Text>
              </View>
            </View>
          </ViewAnnotation>
        )}
      </MapLibreMap>

      {selectedMember && (
        <View style={styles.memberCallout}>
          <Text style={styles.calloutTitle}>{selectedMember.name}</Text>
          <Text style={styles.calloutSubtitle}>
            {selectedMember.status || selectedMember.role}
          </Text>
        </View>
      )}

      <View
        pointerEvents="none"
        style={[
          styles.attributionBadge,
          isDark ? { backgroundColor: 'rgba(24, 21, 30, 0.85)' } : null,
        ]}
      >
        <Text
          style={[styles.attributionText, isDark ? { color: '#E5E7EB' } : null]}
          numberOfLines={1}
        >
          {attributionText}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E8ECE9',
  },
  zoneLabelTag: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1.5,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: 180,
  },
  zoneLabelText: {
    fontSize: 10,
    fontWeight: '700',
  },
  memberWrap: {
    alignItems: 'center',
  },
  memberLabelPill: {
    backgroundColor: 'rgba(25, 30, 28, 0.88)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginTop: 3,
    maxWidth: 170,
  },
  memberLabelText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '600',
  },
  dragPinWrap: {
    alignItems: 'center',
  },
  dragPinCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0E7A67',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragPinIcon: {
    fontSize: 16,
  },
  memberCallout: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  calloutTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111827',
  },
  calloutSubtitle: {
    fontSize: 11.5,
    color: '#4B5563',
    marginTop: 2,
  },
  attributionBadge: {
    position: 'absolute',
    bottom: 6,
    left: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    maxWidth: '75%',
  },
  attributionText: {
    fontSize: 9,
    color: '#374151',
  },
});

export default MapLibreAdapter;
