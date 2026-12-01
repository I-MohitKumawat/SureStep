/**
 * SureStep — src/components/routines/AuthorizedRoutineImage.tsx
 *
 * Displays routine instruction images securely across native (Firebase Bearer
 * header on <Image>) and web (authorized blob fetch via apiClient), with
 * loading and missing/expired error fallbacks.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleProp,
  Text,
  View,
  type ImageResizeMode,
  type ImageStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import apiClient, {
  getFirebaseToken,
  resolveApiResourceUrl,
} from '../../services/apiClient';
import { useTheme } from '../../theme/ThemeContext';

export interface AuthorizedRoutineImageProps {
  uri?: string | null;
  className?: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
  hideOnError?: boolean;
  onImageError?: () => void;
}

function isLocalDraftUri(uri: string): boolean {
  return (
    uri.startsWith('file://') ||
    uri.startsWith('content://') ||
    uri.startsWith('ph://') ||
    uri.startsWith('assets-library://') ||
    uri.startsWith('blob:')
  );
}

export const AuthorizedRoutineImage: React.FC<AuthorizedRoutineImageProps> = ({
  uri,
  className = 'w-full h-36 rounded-xl',
  style,
  resizeMode = 'cover',
  accessibilityLabel = 'Routine step reference image',
  hideOnError = false,
  onImageError,
}) => {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);

  const rawUri = (uri ?? '').trim();
  const isLocal = Boolean(rawUri) && isLocalDraftUri(rawUri);
  const resolvedUrl = rawUri ? resolveApiResourceUrl(rawUri) : '';
  const requiresAuthHeader =
    Boolean(rawUri) &&
    !isLocal &&
    (rawUri.startsWith('/') || resolvedUrl.includes('/routines/media/'));

  useEffect(() => {
    setHasError(false);
    setLoading(true);
  }, [rawUri, retrySeed]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!rawUri) {
      setTokenReady(true);
      setLoading(false);
      return;
    }

    if (isLocal || !requiresAuthHeader) {
      setAuthToken(null);
      setTokenReady(true);
      return;
    }

    if (Platform.OS === 'web') {
      setTokenReady(false);
      void apiClient
        .get(resolvedUrl, { responseType: 'blob' })
        .then((res) => {
          if (!active) return;
          objectUrl = URL.createObjectURL(res.data);
          setWebBlobUrl(objectUrl);
          setTokenReady(true);
          setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setHasError(true);
          setTokenReady(true);
          setLoading(false);
          onImageError?.();
        });
    } else {
      setTokenReady(false);
      void getFirebaseToken().then((token) => {
        if (!active) return;
        setAuthToken(token);
        setTokenReady(true);
      });
    }

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [isLocal, onImageError, rawUri, requiresAuthHeader, resolvedUrl, retrySeed]);

  if (!rawUri) return null;

  if (hasError) {
    if (hideOnError) return null;
    return (
      <View
        className={`${className} border items-center justify-center px-3 py-4`}
        style={[
          {
            backgroundColor: isDark ? '#16201E' : '#F5F8F6',
            borderColor: theme.colors.borderSubtle,
          },
          style as any,
        ]}
      >
        <Feather name="image" size={20} color={theme.colors.textSecondary} />
        <Text
          className="font-inter-medium text-xs text-center mt-1.5"
          style={{ color: theme.colors.textSecondary }}
        >
          Image unavailable
        </Text>
        <Pressable
          onPress={() => setRetrySeed((s) => s + 1)}
          accessibilityRole="button"
          accessibilityLabel="Retry loading image"
          className="mt-2 px-3 py-1 rounded-lg border active:opacity-75"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
          }}
        >
          <Text className="font-inter-semibold text-xs" style={{ color: '#0E7A67' }}>
            Retry
          </Text>
        </Pressable>
      </View>
    );
  }

  const effectiveUri =
    Platform.OS === 'web' && requiresAuthHeader ? webBlobUrl : resolvedUrl;

  const source =
    requiresAuthHeader && Platform.OS !== 'web' && authToken
      ? {
          uri: resolvedUrl,
          headers: { Authorization: `Bearer ${authToken}` },
        }
      : effectiveUri
        ? { uri: effectiveUri }
        : undefined;

  const imageWidthStyle = { width: '100%', height: '100%' } as const;

  return (
    <View className={`${className} overflow-hidden relative`} style={style as any}>
      {tokenReady && source ? (
        <Image
          source={source}
          style={imageWidthStyle}
          resizeMode={resizeMode}
          accessibilityLabel={accessibilityLabel}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setHasError(true);
            onImageError?.();
          }}
        />
      ) : null}

      {(!tokenReady || loading) && !hasError ? (
        <View
          className="absolute inset-0 items-center justify-center"
          style={{ backgroundColor: isDark ? '#16201E' : '#F5F8F6' }}
        >
          <ActivityIndicator size="small" color="#0E7A67" />
        </View>
      ) : null}
    </View>
  );
};
