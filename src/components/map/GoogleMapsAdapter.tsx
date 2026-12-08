import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import MapView, { Callout, Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { isGoogleMapsDisabled, isValidMapCoord } from '../../utils/mapConfig';
import { MapFallback } from '../shared/MapFallback';
import { MemberMarkerContent } from '../shared/MemberMarkerContent';
import type { SureStepMapViewProps } from './map.types';

function zoomToLatDelta(zoom: number): number {
  const safeZoom = Math.min(20, Math.max(2, zoom));
  return 360 / Math.pow(2, safeZoom);
}

/**
 * Google Maps adapter (`react-native-maps`) preserved for provider-level switching
 * without changing screen or domain contracts.
 */
export const GoogleMapsAdapter: React.FC<SureStepMapViewProps> = ({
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
  const mapRef = useRef<MapView>(null);
  const lastCameraResetKeyRef = useRef<string | number | undefined>(cameraResetKey);
  const [mapFailed, setMapFailed] = useState(false);

  const centerValid = isValidMapCoord(center?.latitude, center?.longitude);
  const delta = useMemo(() => zoomToLatDelta(zoom), [zoom]);

  useEffect(() => {
    setMapFailed(false);
  }, [centerValid, cameraResetKey]);

  useEffect(() => {
    if (!centerValid) return;
    if (cameraResetKey === undefined || cameraResetKey === lastCameraResetKeyRef.current) {
      return;
    }
    lastCameraResetKeyRef.current = cameraResetKey;
    mapRef.current?.animateToRegion(
      {
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      },
      350,
    );
  }, [centerValid, cameraResetKey, center?.latitude, center?.longitude, delta]);

  if (Platform.OS === 'web' || isGoogleMapsDisabled() || !centerValid || mapFailed) {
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

  const validZones = zones.filter(
    (z) =>
      z &&
      isValidMapCoord(z.center?.latitude, z.center?.longitude) &&
      typeof z.radius === 'number' &&
      Number.isFinite(z.radius) &&
      z.radius > 0,
  );
  const validMembers = members.filter(
    (m) => m && isValidMapCoord(m.coords?.latitude, m.coords?.longitude),
  );

  return (
    <View style={[styles.container, style]}>
      <MapView
        ref={mapRef}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        style={StyleSheet.absoluteFillObject}
        initialRegion={{
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: delta,
          longitudeDelta: delta,
        }}
        scrollEnabled={interactive}
        zoomEnabled={interactive}
        rotateEnabled={false}
        pitchEnabled={false}
        onMapReady={() => onMapReady?.()}
        onPress={(e) => {
          if (!draggablePin || !onLocationChange) return;
          const coord = e.nativeEvent?.coordinate;
          if (coord && isValidMapCoord(coord.latitude, coord.longitude)) {
            onLocationChange({ latitude: coord.latitude, longitude: coord.longitude });
          }
        }}
        onRegionChangeComplete={(region) => {
          if (!onCameraChange || !isValidMapCoord(region.latitude, region.longitude)) return;
          const approxZoom = Math.round(Math.log2(360 / Math.max(0.0005, region.latitudeDelta)));
          onCameraChange({
            center: { latitude: region.latitude, longitude: region.longitude },
            zoom: approxZoom,
          });
        }}
      >
        {trail.filter((pt) => pt && isValidMapCoord(pt.latitude, pt.longitude)).length >= 2 && (
          <Polyline
            coordinates={trail.filter((pt) => pt && isValidMapCoord(pt.latitude, pt.longitude))}
            strokeColor={trailColor || (isBreach ? '#DC2626' : '#0E7A67')}
            strokeWidth={3.5}
            lineDashPattern={[6, 4]}
          />
        )}

        {validZones.map((z) => {
          const isHard = z.boundaryType === 'hard';
          const stroke = z.color || (isBreach || isHard ? '#C93B2B' : '#0E7A67');
          return (
            <Circle
              key={z.id}
              center={z.center}
              radius={z.radius}
              strokeColor={stroke}
              fillColor={`${stroke}29`}
              strokeWidth={2.5}
              onLayout={() => undefined}
            />
          );
        })}

        {validMembers.map((m) => (
          <Marker
            key={m.id}
            coordinate={m.coords}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={false}
          >
            <MemberMarkerContent name={m.name} role={m.role} photoUrl={m.photoUrl ?? null} />
            <Callout>
              <View style={styles.callout}>
                <Text style={styles.calloutTitle}>{m.name}</Text>
                <Text style={styles.calloutSub}>{m.status || m.role}</Text>
              </View>
            </Callout>
          </Marker>
        ))}

        {draggablePin && hasSelectedCenter && (
          <Marker
            coordinate={center}
            draggable
            onDragEnd={(e) => {
              const coord = e.nativeEvent?.coordinate;
              if (coord && isValidMapCoord(coord.latitude, coord.longitude) && onLocationChange) {
                onLocationChange({ latitude: coord.latitude, longitude: coord.longitude });
              }
            }}
            onPress={() => {
              if (mapFailed) onMapError?.();
            }}
          />
        )}
      </MapView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E8ECE9',
  },
  callout: {
    minWidth: 140,
    padding: 4,
  },
  calloutTitle: {
    fontWeight: '700',
    fontSize: 13,
    color: '#111827',
  },
  calloutSub: {
    fontSize: 11.5,
    color: '#4B5563',
    marginTop: 2,
  },
});

export default GoogleMapsAdapter;
