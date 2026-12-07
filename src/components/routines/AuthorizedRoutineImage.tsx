/**
 * SureStep — src/components/routines/AuthorizedRoutineImage.tsx
 *
 * Displays routine instruction images securely across native (Firebase Bearer
 * header on <Image>) and web (authorized blob fetch via apiClient), with
 * strict origin + path validation, clean token/blob resets on account or URI
 * changes, and loading/retry fallbacks.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import { AuthContext } from '../../context/AuthContext';
import apiClient, {
  API_BASE_URL,
  API_ORIGIN,
  getFirebaseToken,
} from '../../services/apiClient';
import { useTheme } from '../../theme/ThemeContext';
import { classifyRoutineImageUri } from '../../utils/routineMediaUri';

export interface AuthorizedRoutineImageProps {
  uri?: string | null;
  className?: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
  hideOnError?: boolean;
  onImageError?: () => void;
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
  const authCtx = useContext(AuthContext);
  const authUserId = authCtx?.status === 'authenticated' ? authCtx.user?.id ?? null : null;

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);

  const onImageErrorRef = useRef(onImageError);
  useEffect(() => {
    onImageErrorRef.current = onImageError;
  }, [onImageError]);

  const rawUri = (uri ?? '').trim();
  const classification = useMemo(
    () => classifyRoutineImageUri(rawUri, API_BASE_URL),
    [rawUri],
  );
  const { kind, resolvedUrl, apiRelativePath, requiresAuth: requiresAuthHeader } = classification;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    // Immediately clear stale credentials and blob URLs when URI or account changes
    setAuthToken(null);
    setWebBlobUrl((prev) => {
      if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(prev);
      }
      return null;
    });
    setHasError(false);

    if (kind === 'empty') {
      setTokenReady(true);
      setLoading(false);
      return;
    }

    if (kind === 'blocked' || !resolvedUrl) {
      setTokenReady(true);
      setLoading(false);
      setHasError(true);
      onImageErrorRef.current?.();
      return;
    }

    if (!requiresAuthHeader) {
      setTokenReady(true);
      setLoading(kind === 'local' ? false : true);
      return;
    }

    setTokenReady(false);
    setLoading(true);

    if (Platform.OS === 'web') {
      const targetUrl = apiRelativePath ?? resolvedUrl;
      void apiClient
        .get(targetUrl, {
          responseType: 'blob',
          maxRedirects: 0,
        })
        .then((res) => {
          if (!active) return;
          const responseUrl = (res?.request as any)?.responseURL;
          if (typeof responseUrl === 'string' && responseUrl && API_ORIGIN) {
            try {
              if (new URL(responseUrl).origin !== API_ORIGIN) {
                throw new Error('Cross-origin image redirect blocked');
              }
            } catch {
              setHasError(true);
              setTokenReady(true);
              setLoading(false);
              onImageErrorRef.current?.();
              return;
            }
          }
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
          onImageErrorRef.current?.();
        });
    } else {
      void getFirebaseToken()
        .then((token) => {
          if (!active) return;
          if (!token) {
            setAuthToken(null);
            setHasError(true);
            setTokenReady(true);
            setLoading(false);
            onImageErrorRef.current?.();
            return;
          }
          setAuthToken(token);
          setTokenReady(true);
        })
        .catch(() => {
          if (!active) return;
          setAuthToken(null);
          setHasError(true);
          setTokenReady(true);
          setLoading(false);
          onImageErrorRef.current?.();
        });
    }

    return () => {
      active = false;
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [apiRelativePath, authUserId, kind, requiresAuthHeader, resolvedUrl, retrySeed]);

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
          android_ripple={{ color: theme.colors.borderSubtle }}
          className="mt-2 min-h-[44px] px-4 justify-center rounded-xl border"
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
          }}
        >
          <Text
            className="font-inter-semibold text-[13px]"
            style={{ color: isDark ? '#6EE7B7' : '#0E7A67' }}
          >
            Retry
          </Text>
        </Pressable>
      </View>
    );
  }

  const effectiveUri =
    Platform.OS === 'web' && requiresAuthHeader ? webBlobUrl : resolvedUrl;

  const source =
    requiresAuthHeader && Platform.OS !== 'web'
      ? authToken && resolvedUrl
        ? {
            uri: resolvedUrl,
            headers: { Authorization: `Bearer ${authToken}` },
          }
        : undefined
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
            onImageErrorRef.current?.();
          }}
        />
      ) : null}

      {(!tokenReady || loading) && !hasError ? (
        <View
          className="absolute inset-0 items-center justify-center"
          style={{ backgroundColor: isDark ? '#16201E' : '#F5F8F6' }}
        >
          <ActivityIndicator size="small" color={isDark ? '#6EE7B7' : '#0E7A67'} />
        </View>
      ) : null}
    </View>
  );
};
