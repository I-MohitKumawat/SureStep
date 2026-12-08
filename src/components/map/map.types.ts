import type { StyleProp, ViewStyle } from 'react-native';

export type MapProviderId = 'maplibre' | 'google';

export interface MapLatLng {
  latitude: number;
  longitude: number;
}

export type MapCoordinate = MapLatLng;

export interface MapZone {
  id: string;
  name: string;
  center: MapLatLng;
  radius: number; // in meters
  boundaryType?: 'soft' | 'hard';
  color?: string;
}

export interface MapMember {
  id: string;
  name: string;
  role: 'PATIENT' | 'CAREGIVER' | 'FAMILY';
  coords: MapLatLng;
  photoUrl?: string | null;
  status?: string;
  subLabel?: string;
}

export interface MapCameraRegion {
  center: MapLatLng;
  zoom: number;
  bearing?: number;
  pitch?: number;
}

export interface SureStepMapViewProps {
  center: MapLatLng;
  zoom?: number;
  zones?: MapZone[];
  members?: MapMember[];
  trail?: MapLatLng[];
  trailColor?: string;
  isBreach?: boolean;
  interactive?: boolean;
  draggablePin?: boolean;
  hasSelectedCenter?: boolean;
  cameraResetKey?: string | number;
  provider?: MapProviderId;
  fallbackPatientName?: string;
  onLocationChange?: (coords: MapLatLng) => void;
  onCameraChange?: (region: MapCameraRegion) => void;
  onMapReady?: () => void;
  onMapError?: () => void;
  style?: StyleProp<ViewStyle>;
}
