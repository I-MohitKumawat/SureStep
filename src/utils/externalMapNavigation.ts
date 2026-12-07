import { Alert, Linking } from 'react-native';
import type { MapCoordinate } from '../components/shared/SureStepMapView';
import { buildExternalMapUrl, isValidMapCoord } from './mapConfig';

export function validMapCoordinate(value?: MapCoordinate | null): value is MapCoordinate {
  return !!value && isValidMapCoord(value.latitude, value.longitude);
}

/**
 * Opens official Google Maps external URL with explicit user confirmation.
 * Transmits ONLY numeric coordinates — never patient names, medical details, or IDs.
 */
export function openExternalMap(
  coords: MapCoordinate,
  mode: 'view' | 'directions' = 'directions',
) {
  const url = validMapCoordinate(coords) ? buildExternalMapUrl(coords, mode) : null;
  if (!url) return;
  Alert.alert(
    'Open Google Maps?',
    'The reported coordinates will be shared with Google Maps. They may not be current.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: mode === 'directions' ? 'Get directions' : 'Open map',
        onPress: () => {
          void Linking.openURL(url).catch(() =>
            Alert.alert('Map unavailable', 'Could not open Google Maps.'),
          );
        },
      },
    ],
  );
}
