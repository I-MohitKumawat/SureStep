/**
 * SureStep — src/components/memories/AuthorizedMemoryMedia.tsx
 *
 * Renders patient-scoped private memory photos and short videos across native
 * (Firebase Bearer headers on Image / expo-av Video) and web (same-origin blob
 * fetch via apiClient), while keeping legacy public HTTP(S) URLs unauthenticated.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  View,
  type ImageResizeMode,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { ResizeMode, Video } from 'expo-av';
import { AuthContext } from '../../context/AuthContext';
import apiClient, {
  API_BASE_URL,
  API_ORIGIN,
  getFirebaseToken,
} from '../../services/apiClient';
import { classifyMemoryMediaUri } from '../../utils/routineMediaUri';

interface AuthorizedMediaState {
  resolvedUri: string | null;
  requiresAuth: boolean;
  authToken: string | null;
  webBlobUrl: string | null;
  ready: boolean;
  tokenError: boolean;
}

function useAuthorizedMemorySource(
  rawUri?: string | null,
  retrySeed = 0,
  onAuthError?: () => void,
): AuthorizedMediaState {
  const authCtx = useContext(AuthContext);
  const authUserId = authCtx?.status === 'authenticated' ? authCtx.user?.id ?? null : null;

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [tokenError, setTokenError] = useState(false);

  const onErrorRef = useRef(onAuthError);
  useEffect(() => {
    onErrorRef.current = onAuthError;
  }, [onAuthError]);

  const trimmed = (rawUri ?? '').trim();
  const classification = useMemo(
    () => classifyMemoryMediaUri(trimmed, API_BASE_URL),
    [trimmed],
  );
  const { kind, resolvedUrl, apiRelativePath, requiresAuth } = classification;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setAuthToken(null);
    setTokenError(false);
    setWebBlobUrl((prev) => {
      if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(prev);
      }
      return null;
    });

    if (kind === 'empty') {
      setReady(true);
      return;
    }

    if (kind === 'blocked' || !resolvedUrl) {
      setTokenError(true);
      setReady(true);
      onErrorRef.current?.();
      return;
    }

    if (!requiresAuth) {
      setReady(true);
      return;
    }

    setReady(false);

    if (Platform.OS === 'web') {
      const target = apiRelativePath ?? resolvedUrl;
      void apiClient
        .get(target, { responseType: 'blob', maxRedirects: 0 })
        .then((res) => {
          if (!active) return;
          const responseUrl = (res?.request as any)?.responseURL;
          if (typeof responseUrl === 'string' && responseUrl && API_ORIGIN) {
            try {
              if (new URL(responseUrl).origin !== API_ORIGIN) {
                throw new Error('Cross-origin media redirect blocked');
              }
            } catch {
              setTokenError(true);
              setReady(true);
              onErrorRef.current?.();
              return;
            }
          }
          objectUrl = URL.createObjectURL(res.data);
          setWebBlobUrl(objectUrl);
          setReady(true);
        })
        .catch(() => {
          if (!active) return;
          setTokenError(true);
          setReady(true);
          onErrorRef.current?.();
        });
    } else {
      void getFirebaseToken()
        .then((token) => {
          if (!active) return;
          if (!token) {
            setTokenError(true);
            setReady(true);
            onErrorRef.current?.();
            return;
          }
          setAuthToken(token);
          setReady(true);
        })
        .catch(() => {
          if (!active) return;
          setTokenError(true);
          setReady(true);
          onErrorRef.current?.();
        });
    }

    return () => {
      active = false;
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [apiRelativePath, authUserId, kind, requiresAuth, resolvedUrl, retrySeed]);

  return {
    resolvedUri: resolvedUrl || null,
    requiresAuth,
    authToken,
    webBlobUrl,
    ready,
    tokenError,
  };
}

export const AuthorizedMemoryImage: React.FC<{
  uri?: string | null;
  style?: StyleProp<ImageStyle>;
  resizeMode?: ImageResizeMode;
  accessibilityLabel?: string;
  accentColor?: string;
  retrySeed?: number;
  onLoadStart?: () => void;
  onLoadEnd?: () => void;
  onError?: () => void;
}> = ({
  uri,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  accentColor = '#0E7A67',
  retrySeed = 0,
  onLoadStart,
  onLoadEnd,
  onError,
}) => {
  const { resolvedUri, requiresAuth, authToken, webBlobUrl, ready, tokenError } =
    useAuthorizedMemorySource(uri, retrySeed, onError);

  if (tokenError || !resolvedUri) return null;

  if (!ready) {
    return (
      <View style={[style as StyleProp<ViewStyle>, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={accentColor} />
      </View>
    );
  }

  const effectiveUri = Platform.OS === 'web' && requiresAuth ? webBlobUrl : resolvedUri;
  if (!effectiveUri) return null;

  const source =
    requiresAuth && Platform.OS !== 'web' && authToken
      ? { uri: effectiveUri, headers: { Authorization: `Bearer ${authToken}` } }
      : { uri: effectiveUri };

  return (
    <Image
      source={source}
      style={style}
      resizeMode={resizeMode}
      accessibilityLabel={accessibilityLabel}
      onLoadStart={onLoadStart}
      onLoadEnd={onLoadEnd}
      onError={onError}
    />
  );
};

export const AuthorizedMemoryVideo: React.FC<{
  uri?: string | null;
  style?: StyleProp<ViewStyle>;
  accentColor?: string;
  retrySeed?: number;
  onError?: () => void;
}> = ({ uri, style, accentColor = '#0E7A67', retrySeed = 0, onError }) => {
  const { resolvedUri, requiresAuth, authToken, webBlobUrl, ready, tokenError } =
    useAuthorizedMemorySource(uri, retrySeed, onError);

  if (tokenError || !resolvedUri) return null;

  if (!ready) {
    return (
      <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000' }]}>
        <ActivityIndicator color={accentColor} />
      </View>
    );
  }

  const effectiveUri = Platform.OS === 'web' && requiresAuth ? webBlobUrl : resolvedUri;
  if (!effectiveUri) return null;

  const source =
    requiresAuth && Platform.OS !== 'web' && authToken
      ? { uri: effectiveUri, headers: { Authorization: `Bearer ${authToken}` } }
      : { uri: effectiveUri };

  return (
    <Video
      source={source}
      useNativeControls
      shouldPlay={false}
      isLooping={false}
      resizeMode={ResizeMode.CONTAIN}
      style={style}
      onError={onError}
    />
  );
};
