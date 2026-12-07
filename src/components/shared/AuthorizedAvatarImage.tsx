import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Image, Platform, type ImageStyle, type StyleProp } from 'react-native';
import { AuthContext } from '../../context/AuthContext';
import apiClient, {
  API_BASE_URL,
  API_ORIGIN,
  getFirebaseToken,
} from '../../services/apiClient';
import { classifyProfilePhotoUri } from '../../utils/routineMediaUri';

interface AuthorizedAvatarImageProps {
  uri?: string | null;
  accessibilityLabel?: string;
  style?: StyleProp<ImageStyle>;
  className?: string;
  fallback: React.ReactNode;
}

export const AuthorizedAvatarImage: React.FC<AuthorizedAvatarImageProps> = ({
  uri,
  accessibilityLabel,
  style,
  className,
  fallback,
}) => {
  const authCtx = useContext(AuthContext);
  const authUserId = authCtx?.status === 'authenticated' ? authCtx.user?.id ?? null : null;

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [webBlobUrl, setWebBlobUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const trimmed = (uri ?? '').trim();
  const classification = useMemo(
    () => classifyProfilePhotoUri(trimmed, API_BASE_URL),
    [trimmed],
  );
  const { kind, resolvedUrl, apiRelativePath, requiresAuth } = classification;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    setFailed(false);
    setAuthToken(null);
    setWebBlobUrl((prev) => {
      if (prev && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(prev);
      }
      return null;
    });

    if (kind === 'empty' || kind === 'blocked' || !resolvedUrl) {
      setReady(false);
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
          if (typeof responseUrl === 'string' && responseUrl) {
            try {
              const parsedRes = new URL(responseUrl);
              if (API_ORIGIN && parsedRes.origin !== API_ORIGIN) {
                setFailed(true);
                setReady(true);
                return;
              }
            } catch {
              setFailed(true);
              setReady(true);
              return;
            }
          }
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && res?.data) {
            objectUrl = URL.createObjectURL(res.data);
            setWebBlobUrl(objectUrl);
          } else {
            setFailed(true);
          }
          setReady(true);
        })
        .catch(() => {
          if (!active) return;
          setFailed(true);
          setReady(true);
        });
    } else {
      void getFirebaseToken()
        .then((tok) => {
          if (!active) return;
          if (!tok) setFailed(true);
          else setAuthToken(tok);
          setReady(true);
        })
        .catch(() => {
          if (!active) return;
          setFailed(true);
          setReady(true);
        });
    }

    return () => {
      active = false;
      if (objectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [kind, resolvedUrl, apiRelativePath, requiresAuth, authUserId]);

  const effectiveUri =
    Platform.OS === 'web' && requiresAuth ? webBlobUrl : resolvedUrl;

  if (
    kind === 'empty' ||
    kind === 'blocked' ||
    !resolvedUrl ||
    !ready ||
    failed ||
    !effectiveUri ||
    (requiresAuth && Platform.OS !== 'web' && !authToken)
  ) {
    return <>{fallback}</>;
  }

  return (
    <Image
      accessibilityLabel={accessibilityLabel}
      className={className}
      style={style}
      resizeMode="cover"
      source={
        requiresAuth && Platform.OS !== 'web' && authToken
          ? { uri: effectiveUri, headers: { Authorization: `Bearer ${authToken}` } }
          : { uri: effectiveUri }
      }
      onError={() => setFailed(true)}
    />
  );
};
