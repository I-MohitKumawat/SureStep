import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { API_BASE_URL } from '../../services/apiClient';
import { fetchPatientMemories, type MemoryItem } from '../../services/memoryService';
import type { ConnectedPerson } from '../../services/relationshipService';
import { classifyMemoryMediaUri } from '../../utils/routineMediaUri';
import { AuthorizedMemoryImage } from './AuthorizedMemoryMedia';
import { AuthorizedAvatarImage } from '../shared/AuthorizedAvatarImage';
import { withUiRequestTimeout } from '../../utils/uiRequestTimeout';
import { useAuth } from '../../hooks/useAuth';
import {
  OFFLINE_CACHE_TTLS,
  purgeOfflineCacheForUser,
  readEncryptedUserCache,
  writeEncryptedUserCache,
} from '../../utils/offlineCache';
import i18n, { useAppTranslation } from '../../i18n';
import { formatLocalizedDate } from '../../i18n/formatting';

export function useMemoryColors(family = false) {
  const { mode } = useTheme();
  const dark = mode === 'dark';
  return {
    bg: dark ? '#121816' : family ? '#F7F4FA' : '#FAF8F5',
    surface: dark ? '#1C2422' : '#FFFFFF',
    border: dark ? '#34423D' : family ? '#E5DDED' : '#E5E0D8',
    text: dark ? '#F5F7F6' : '#161E1C',
    muted: dark ? '#B2C0BA' : '#52605D',
    accent: dark ? (family ? '#D8C6F4' : '#6EE7B7') : family ? '#655481' : '#0E7A67',
    primary: family ? '#655481' : '#0E7A67',
    soft: dark ? (family ? '#352C43' : '#203E32') : family ? '#ECE3F8' : '#E4F3EC',
    danger: dark ? '#FCA5A5' : '#B91C1C',
  };
}
export type MemoryColors = ReturnType<typeof useMemoryColors>;
export const authorOf = (m: MemoryItem) => m.creator_name || i18n.t('patient:memoriesUi.sharedMemoryFallback');
export function memoryDate(m: MemoryItem) {
  const date = new Date(m.created_at);
  return Number.isNaN(date.getTime()) ? '' : formatLocalizedDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
}
export function isToday(m: MemoryItem) {
  return new Date(m.created_at).toDateString() === new Date().toDateString();
}

/**
 * Resolves either:
 *   - Private same-origin patient memory media (`/patients/:pid/memories/media/:mid`)
 *   - Legacy external HTTP(S) URLs (rendered without auth tokens)
 * Never exposes `file://`, raw storage keys, `/uploads/`, or blocked URIs.
 */
export const remoteMedia = (value?: string | null) => {
  const classified = classifyMemoryMediaUri(value, API_BASE_URL);
  if (classified.kind === 'authorized-media' || classified.kind === 'public-external') {
    return classified.resolvedUrl;
  }
  return undefined;
};

export function useMemoryPage(patientId: string, personId?: string, limit = 24, enabled = true) {
  const { user, isOfflineMode } = useAuth();
  const canUseCache = Boolean(user?.id && user.role === 'PATIENT' && user.id === patientId && !personId);
  const cacheScope = `memory_meta:${patientId}`;
  const scope = JSON.stringify([user?.id, patientId, personId]);
  const [page, setPage] = useState<{ scope: string; items: MemoryItem[]; cursor: string | null }>({ scope, items: [], cursor: null });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState(false);
  const [staleAt, setStaleAt] = useState<number | null>(null);
  const seq = useRef(0);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  activeUserIdRef.current = user?.id ?? null;
  const items = page.scope === scope ? page.items : [];
  const itemsCountRef = useRef(0);
  itemsCountRef.current = items.length;
  const cursor = page.scope === scope ? page.cursor : null;
  const load = useCallback(async (refresh = false, next?: string) => {
    const id = ++seq.current;
    const capturedUserId = user?.id ?? null;
    if (!patientId || !enabled) {
      setLoading(false);
      setRefreshing(false);
      setMoreLoading(false);
      return;
    }

    if (isOfflineMode && canUseCache && capturedUserId && !next) {
      const cached = await readEncryptedUserCache<MemoryItem[]>(capturedUserId, cacheScope);
      if (seq.current !== id || activeUserIdRef.current !== capturedUserId) return;
      if (cached?.value) {
        setPage({ scope, items: cached.value, cursor: null });
        setStaleAt(cached.cachedAt);
        setError(false);
      } else {
        setPage({ scope, items: [], cursor: null });
        setStaleAt(null);
        setError(true);
      }
      setLoading(false);
      setRefreshing(false);
      setMoreLoading(false);
      return;
    }

    setError(false);
    setLoading(!refresh && !next && itemsCountRef.current === 0);
    setRefreshing(refresh);
    setMoreLoading(Boolean(next));
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const res = await withUiRequestTimeout(
        fetchPatientMemories(patientId, { limit, personId, cursor: next, throwOnError: true, signal: controller?.signal }),
        10_000,
        () => controller?.abort(),
      );
      if (seq.current !== id || activeUserIdRef.current !== capturedUserId) return;
      const incoming = res.memories.filter(
        (m) => m.patient_id === patientId && (!personId || m.creator_id === personId || m.associated_person_id === personId),
      );
      setPage((old) => {
        const all = next && old.scope === scope ? [...old.items, ...incoming] : incoming;
        return {
          scope,
          items: [...new Map(all.map((m) => [m.id, m])).values()],
          cursor: res.has_more && res.next_cursor !== next ? res.next_cursor : null,
        };
      });
      setStaleAt(null);
      if (canUseCache && !next && capturedUserId && activeUserIdRef.current === capturedUserId) {
        void writeEncryptedUserCache(capturedUserId, cacheScope, incoming.slice(0, 24), OFFLINE_CACHE_TTLS.MEMORY_META_MS);
      }
    } catch (e: any) {
      if (seq.current !== id || activeUserIdRef.current !== capturedUserId) return;
      const httpStatus = e?.response?.status;
      if ((httpStatus === 401 || httpStatus === 403) && capturedUserId) {
        setPage({ scope, items: [], cursor: null });
        setStaleAt(null);
        void purgeOfflineCacheForUser(capturedUserId);
      } else if (canUseCache && capturedUserId && !next) {
        const cached = await readEncryptedUserCache<MemoryItem[]>(capturedUserId, cacheScope);
        if (seq.current === id && activeUserIdRef.current === capturedUserId && cached?.value?.length) {
          setPage((old) =>
            old.scope === scope && old.items.length > 0
              ? old
              : { scope, items: cached.value, cursor: null },
          );
          setStaleAt(cached.cachedAt);
        }
      }
      if (seq.current === id) setError(true);
    } finally {
      if (seq.current === id) {
        setLoading(false);
        setRefreshing(false);
        setMoreLoading(false);
      }
    }
  }, [patientId, personId, limit, scope, enabled, isOfflineMode, canUseCache, user?.id, cacheScope]);
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  const reload = useCallback(() => load(true), [load]);
  return {
    items,
    loading,
    refreshing,
    moreLoading,
    error,
    staleAt,
    reload,
    loadMore: () => {
      if (cursor && !moreLoading && !loading && !refreshing) void load(false, cursor);
    },
    hasMore: Boolean(cursor),
    removeLocal: (id: string) =>
      setPage((old) => (old.scope === scope ? { ...old, items: old.items.filter((m) => m.id !== id) } : old)),
    updateLocal: (updated: MemoryItem) =>
      setPage((old) => (old.scope === scope ? { ...old, items: old.items.map((m) => (m.id === updated.id ? updated : m)) } : old)),
  };
}

export function Avatar({ name, uri, size = 72, colors }: { name: string; uri?: string | null; size?: number; colors: MemoryColors }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((x) => x[0] || '').join('').toUpperCase() || '?';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.soft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <AuthorizedAvatarImage
        uri={uri}
        accessibilityLabel={i18n.t('common:account.profilePhoto', { name })}
        style={{ width: size, height: size }}
        fallback={
          <Text className="font-inter-semibold" style={{ color: colors.accent, fontSize: size * 0.32 }}>
            {initials}
          </Text>
        }
      />
    </View>
  );
}

export async function callPerson(person: ConnectedPerson) {
  const phone = person.phone?.replace(/[^0-9+]/g, '');
  if (!phone || !/^\+?\d+$/.test(phone)) {
    Alert.alert(
      i18n.t('patient:memoriesUi.phoneUnavailableTitle'),
      i18n.t('patient:memoriesUi.phoneUnavailableBody'),
    );
    return;
  }
  try {
    const url = `tel:${phone}`;
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      i18n.t('patient:memoriesUi.dialErrorTitle'),
      i18n.t('patient:memoriesUi.dialManualBody', { phone }),
    );
  }
}

export function Action({
  label,
  onPress,
  colors,
  icon,
  primary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  colors: MemoryColors;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="min-h-[48px] flex-row items-center justify-center gap-2 rounded-[14px] px-3 py-3"
      style={{ backgroundColor: primary ? colors.primary : colors.soft, opacity: disabled ? 0.45 : 1 }}
    >
      {icon && <Ionicons name={icon} size={20} color={primary ? '#FFFFFF' : colors.accent} />}
      <Text className="font-inter-semibold text-[15px] leading-[21px] text-center" style={{ color: primary ? '#FFFFFF' : colors.accent, flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Back({ onPress, colors }: { onPress: () => void; colors: MemoryColors }) {
  const { t } = useAppTranslation('common');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('actions.goBack')}
      onPress={onPress}
      className="min-h-[44px] flex-row items-center gap-1 self-start"
      style={{ opacity: 1 }}
    >
      <Ionicons name="chevron-back" size={23} color={colors.text} />
      <Text className="font-inter-medium text-[15px]" style={{ color: colors.text }}>{t('actions.back')}</Text>
    </Pressable>
  );
}

export function MemoryState({
  colors,
  loading,
  error,
  empty,
  retry,
  subject = 'memories',
}: {
  colors: MemoryColors;
  loading?: boolean;
  error?: boolean;
  empty: string;
  retry?: () => void;
  subject?: string;
}) {
  const { t } = useAppTranslation('patient');
  const translatedSubject =
    subject === 'memories'
      ? t('memoriesUi.subjectMemories')
      : subject === 'people'
        ? t('memoriesUi.subjectPeople')
        : subject;
  return (
    <View className="items-center rounded-[20px] border p-6 gap-3" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
      {loading ? <ActivityIndicator color={colors.accent} /> : <Ionicons name={error ? 'cloud-offline-outline' : 'images-outline'} size={32} color={colors.accent} />}
      <Text className="font-inter-medium text-[15px] leading-[22px] text-center" style={{ color: colors.text }}>
        {loading
          ? t('memoriesUi.loadingSubject', { subject: translatedSubject })
          : error
            ? t('memoriesUi.loadErrorSubject', { subject: translatedSubject })
            : empty}
      </Text>
      {error && retry && <Action colors={colors} label={t('common:actions.tryAgain')} icon="refresh" onPress={retry} />}
    </View>
  );
}

export function MemoryTile({
  memory,
  colors,
  onPress,
  onEdit,
  onRemove,
  large = false,
}: {
  memory: MemoryItem;
  colors: MemoryColors;
  onPress: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  large?: boolean;
}) {
  const { t } = useAppTranslation('patient');
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [memory.media_key]);
  const uri = remoteMedia(memory.media_key);
  const photo = memory.media_type === 'PHOTO' && uri && !failed;
  const video = memory.media_type === 'VIDEO';
  return (
    <View className="rounded-[18px] border overflow-hidden" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${memory.title}, ${authorOf(memory)}`} onPress={onPress} style={{ opacity: 1 }}>
        {photo ? (
          <AuthorizedMemoryImage
            uri={memory.media_key}
            accentColor={colors.accent}
            onError={() => setFailed(true)}
            style={{ width: '100%', aspectRatio: large ? 1.6 : 1.15 }}
            resizeMode="cover"
            accessibilityLabel={memory.title}
          />
        ) : (
          <View className="items-center justify-center gap-2 p-4" style={{ backgroundColor: colors.soft, minHeight: large ? 126 : 104 }}>
            <Ionicons name={video ? 'play-circle-outline' : memory.media_type === 'TEXT' ? 'chatbubble-ellipses-outline' : 'image-outline'} size={32} color={colors.accent} />
            <Text className="font-inter-medium text-[13px] text-center" style={{ color: colors.accent }}>
              {video ? t('memoriesUi.videoLabel') : memory.media_type === 'TEXT' ? t('memoriesUi.noteLabel') : t('memoriesUi.photoUnavailable')}
            </Text>
          </View>
        )}
        <View className="p-3 gap-1">
          <Text className="font-inter-semibold text-[15px] leading-[21px]" numberOfLines={2} style={{ color: colors.text }}>
            {memory.title}
          </Text>
          {!!memory.caption && (
            <Text className="font-inter-regular text-[13px] leading-[19px]" numberOfLines={large ? 4 : 2} style={{ color: colors.muted }}>
              {memory.caption}
            </Text>
          )}
          <Text className="font-inter-medium text-[12px] leading-[18px]" style={{ color: colors.accent }}>
            {authorOf(memory)}
          </Text>
          <Text className="font-inter-regular text-[12px]" style={{ color: colors.muted }}>
            {memoryDate(memory)}
          </Text>
        </View>
      </Pressable>
      {(onEdit || onRemove) && (
        <View className="flex-row border-t" style={{ borderColor: colors.border }}>
          {onEdit && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('memoriesUi.editA11y', { title: memory.title })}
              onPress={onEdit}
              className="flex-1 min-h-[44px] flex-row items-center justify-center gap-1.5"
              style={{
                borderRightWidth: onRemove ? 1 : 0,
                borderRightColor: colors.border,
                opacity: 1,
              }}
            >
              <Ionicons name="create-outline" size={16} color={colors.accent} />
              <Text className="font-inter-medium text-[13px]" style={{ color: colors.accent }}>{t('common:actions.edit')}</Text>
            </Pressable>
          )}
          {onRemove && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('memoriesUi.removeA11y', { title: memory.title })}
              onPress={onRemove}
              className="flex-1 min-h-[44px] flex-row items-center justify-center gap-1.5"
              style={{ opacity: 1 }}
            >
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
              <Text className="font-inter-medium text-[13px]" style={{ color: colors.danger }}>{t('common:actions.remove')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export function MemoryGrid({
  items,
  colors,
  onOpen,
  onEdit,
  onRemove,
}: {
  items: MemoryItem[];
  colors: MemoryColors;
  onOpen: (m: MemoryItem, index: number) => void;
  onEdit?: (m: MemoryItem) => void;
  onRemove?: (m: MemoryItem) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const single = width < 360 || fontScale > 1.3;
  return (
    <View className="flex-row flex-wrap justify-between gap-y-3">
      {items.map((m, i) => (
        <View key={m.id} style={{ width: single ? '100%' : '48%' }}>
          <MemoryTile
            memory={m}
            colors={colors}
            onPress={() => onOpen(m, i)}
            onEdit={onEdit ? () => onEdit(m) : undefined}
            onRemove={onRemove ? () => onRemove(m) : undefined}
          />
        </View>
      ))}
    </View>
  );
}
