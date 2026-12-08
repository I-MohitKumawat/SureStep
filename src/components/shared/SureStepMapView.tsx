import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  areNativeMapsDisabled,
  isValidMapCoord,
  resolveMapProvider,
} from '../../utils/mapConfig';
import { GoogleMapsAdapter } from '../map/GoogleMapsAdapter';
import { MapLibreAdapter } from '../map/MapLibreAdapter';
import type {
  MapCoordinate,
  MapLatLng,
  MapMember,
  MapProviderId,
  MapZone,
  SureStepMapViewProps,
} from '../map/map.types';
import { MapErrorBoundary } from './MapErrorBoundary';
import { MapFallback } from './MapFallback';

export type {
  MapCoordinate,
  MapLatLng,
  MapZone,
  MapMember,
  MapProviderId,
  SureStepMapViewProps,
};

/**
 * Public provider-independent map component.
 * Defaults to MapLibre React Native and supports switching to the Google Maps adapter.
 */
export const SureStepMapView: React.FC<SureStepMapViewProps> = (props) => {
  const centerValid = isValidMapCoord(props.center?.latitude, props.center?.longitude);

  if (areNativeMapsDisabled() || !centerValid) {
    return (
      <View style={[styles.container, props.style]}>
        <MapFallback
          latitude={centerValid ? props.center.latitude : undefined}
          longitude={centerValid ? props.center.longitude : undefined}
          patientName={props.fallbackPatientName}
        />
      </View>
    );
  }

  const activeProvider = resolveMapProvider(props.provider);

  return (
    <View style={[styles.container, props.style]}>
      <MapErrorBoundary>
        {activeProvider === 'google' ? (
          <GoogleMapsAdapter {...props} style={styles.fill} />
        ) : (
          <MapLibreAdapter {...props} style={styles.fill} />
        )}
      </MapErrorBoundary>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  fill: {
    flex: 1,
  },
});

export default SureStepMapView;
