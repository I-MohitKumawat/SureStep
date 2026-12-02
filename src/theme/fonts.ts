/**
 * SureStep — src/theme/fonts.ts
 * Inter font loader. Called once in AppShell via useInterFonts().
 * Migrated from: app/theme/fonts.ts
 */
import { useEffect } from 'react';
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';

export {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
};

/**
 * Returns true once all Inter variants are loaded (or if font loading fails
 * after logging, so AppShell never remains permanently blocked on splash).
 * Call once in AppShell.
 */
export function useInterFonts(): boolean {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  useEffect(() => {
    if (error) {
      console.warn('[fonts] Failed to load Inter font family:', error);
    }
  }, [error]);

  return loaded || Boolean(error);
}

/** Convenience font-family strings — import F wherever fontFamily is needed. */
export const F = {
  regular:   'Inter_400Regular',
  medium:    'Inter_500Medium',
  semiBold:  'Inter_600SemiBold',
  bold:      'Inter_700Bold',
  extraBold: 'Inter_800ExtraBold',
} as const;
