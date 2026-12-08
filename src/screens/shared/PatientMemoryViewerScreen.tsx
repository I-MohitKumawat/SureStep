import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PatientStackParams } from '../../types/navigation.types';
import { useAuth } from '../../hooks/useAuth';
import { fetchMemoryById, markMemoriesViewed } from '../../services/memoryService';
import { getSocket } from '../../services/socketClient';
import { Action, Avatar, authorOf, Back, memoryDate, remoteMedia, useMemoryColors } from '../../components/memories/MemoryUI';
import { AuthorizedMemoryImage, AuthorizedMemoryVideo } from '../../components/memories/AuthorizedMemoryMedia';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientMemoryViewerScreen'>;
export const PatientMemoryViewerScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('patient');
  const { user, status } = useAuth();
  const colors = useMemoryColors(user?.role === 'FAMILY');
  const { height } = useWindowDimensions();
  const initial = route.params.memory;

  // Never mix memory records belonging to different patients in the viewer.
  const baseList = (route.params.memories || []).filter((m) => m.patient_id === initial.patient_id);
  const [memories, setMemories] = useState(() =>
    baseList.some((m) => m.id === initial.id) ? baseList : [initial],
  );
  const [index, setIndex] = useState(() =>
    Math.max(0, memories.findIndex((m) => m.id === initial.id)),
  );
  const [revoked, setRevoked] = useState(false);

  const memory = memories[Math.min(index, Math.max(0, memories.length - 1))] || initial;
  const uri = remoteMedia(memory.media_key);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);

  // Sync route param resets cleanly
  useEffect(() => {
    const filtered = (route.params.memories || []).filter((m) => m.patient_id === initial.patient_id);
    const nextList = filtered.some((m) => m.id === initial.id) ? filtered : [initial];
    setMemories(nextList);
    setIndex(Math.max(0, nextList.findIndex((m) => m.id === initial.id)));
    setRevoked(false);
  }, [initial, route.params.memories]);

  // Drop snapshot immediately if user signs out or identity changes
  useEffect(() => {
    if (status !== 'authenticated' || !user?.id) {
      setRevoked(true);
    }
  }, [status, user?.id]);

  // Revalidate current memory access with backend & mark viewed only on success
  useEffect(() => {
    let active = true;
    if (!memory?.patient_id || !memory?.id || status !== 'authenticated') return;

    void fetchMemoryById(memory.patient_id, memory.id).then((fresh) => {
      if (!active) return;
      if (!fresh) {
        setFailed(true);
        return;
      }
      setMemories((prev) => prev.map((m) => (m.id === fresh.id ? fresh : m)));
      void markMemoriesViewed(memory.patient_id).catch(() => undefined);
    });

    return () => {
      active = false;
    };
  }, [memory?.id, memory?.patient_id, status]);

  // Live socket revocation / deletion handler
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !memory?.patient_id) return;

    socket.emit('join:patient', memory.patient_id);

    const onDeleted = (data: any) => {
      const deletedId = data?.memoryId;
      if (!deletedId) return;
      setMemories((prev) => {
        const next = prev.filter((m) => m.id !== deletedId);
        if (next.length === 0) setRevoked(true);
        return next;
      });
    };

    const onRevoked = () => {
      setRevoked(true);
    };

    socket.on('memory:deleted', onDeleted);
    socket.on('circle:member_removed', onRevoked);
    socket.on('circle:terminated', onRevoked);
    socket.on('relationship:change', onRevoked);

    return () => {
      socket.off('memory:deleted', onDeleted);
      socket.off('circle:member_removed', onRevoked);
      socket.off('circle:terminated', onRevoked);
      socket.off('relationship:change', onRevoked);
    };
  }, [memory?.patient_id]);

  useEffect(() => {
    setFailed(false);
    setLoading(Boolean(uri) && memory.media_type === 'PHOTO');
  }, [memory.id, uri, retry, memory.media_type]);

  if (revoked) {
    return (
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
        <View className="flex-1 px-4 py-6 justify-between">
          <Back colors={colors} onPress={() => navigation.goBack()} />
          <View className="items-center gap-3 px-4">
            <Ionicons name="lock-closed-outline" size={36} color={colors.muted} />
            <Text className="font-inter-semibold text-[18px] text-center" style={{ color: colors.text }}>
              {t('memoryViewer.unavailableTitle')}
            </Text>
            <Text className="font-inter-regular text-[14px] text-center" style={{ color: colors.muted }}>
              {t('memoryViewer.unavailableBody')}
            </Text>
          </View>
          <Action colors={colors} label={t('common:actions.close')} primary onPress={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  const author = authorOf(memory);
  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar barStyle={colors.text === '#F5F7F6' ? 'light-content' : 'dark-content'} />
      <View className="px-4 pt-2 pb-2 flex-row items-center justify-between gap-2">
        <Back colors={colors} onPress={() => navigation.goBack()} />
        <Text className="font-inter-medium text-[14px]" style={{ color: colors.muted }}>
          {t('memoryViewer.counter', {
            current: Math.min(index + 1, memories.length),
            total: memories.length,
          })}
        </Text>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
        <View className="w-full max-w-[640px] self-center gap-4">
          <View className="flex-row items-center gap-3">
            <Avatar colors={colors} name={author} uri={memory.creator_photo_url} size={48} />
            <View className="flex-1">
              <Text className="font-inter-semibold text-[17px]" style={{ color: colors.text }}>{author}</Text>
              <Text className="font-inter-regular text-[13px]" style={{ color: colors.muted }}>{memoryDate(memory)}</Text>
            </View>
          </View>
          {memory.media_type === 'TEXT' ? (
            <View className="rounded-[22px] p-6 gap-4" style={{ backgroundColor: colors.soft }}>
              <Ionicons name="chatbubble-ellipses-outline" size={34} color={colors.accent} />
              <Text className="font-inter-semibold text-[24px] leading-[32px]" style={{ color: colors.text }}>{memory.title}</Text>
              {!!memory.caption && <Text className="font-inter-regular text-[18px] leading-[28px]" style={{ color: colors.text }}>{memory.caption}</Text>}
            </View>
          ) : (
            <>
              <View className="rounded-[20px] overflow-hidden items-center justify-center" style={{ backgroundColor: colors.surface, minHeight: 220 }}>
                {!uri || failed ? (
                  <View className="p-6 gap-3 items-center">
                    <Ionicons name="image-outline" size={36} color={colors.muted} />
                    <Text className="font-inter-medium text-[16px]" style={{ color: colors.text }}>{t('memoryViewer.unavailableTitle')}</Text>
                    {uri && <Action colors={colors} label={t('common:actions.tryAgain')} onPress={() => setRetry((v) => v + 1)} />}
                  </View>
                ) : memory.media_type === 'PHOTO' ? (
                  <View style={{ width: '100%', height: Math.min(height * 0.48, 420) }}>
                    <AuthorizedMemoryImage
                      key={`${memory.id}-${retry}`}
                      uri={memory.media_key}
                      retrySeed={retry}
                      accentColor={colors.accent}
                      resizeMode="contain"
                      onLoadStart={() => setLoading(true)}
                      onLoadEnd={() => setLoading(false)}
                      onError={() => {
                        setFailed(true);
                        setLoading(false);
                      }}
                      style={{ width: '100%', height: '100%' }}
                      accessibilityLabel={memory.title}
                    />
                    {loading && (
                      <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
                        <ActivityIndicator color={colors.accent} />
                      </View>
                    )}
                  </View>
                ) : (
                  <AuthorizedMemoryVideo
                    key={`${memory.id}-${retry}`}
                    uri={memory.media_key}
                    retrySeed={retry}
                    accentColor={colors.accent}
                    style={{ width: '100%', height: Math.min(height * 0.48, 420), backgroundColor: '#000000' }}
                    onError={() => setFailed(true)}
                  />
                )}
              </View>
              <Text className="font-inter-semibold text-[23px] leading-[31px]" style={{ color: colors.text }}>{memory.title}</Text>
              {!!memory.caption && <Text className="font-inter-regular text-[17px] leading-[26px]" style={{ color: colors.text }}>{memory.caption}</Text>}
            </>
          )}
          {!!memory.associated_person_name && memory.associated_person_name !== author && (
            <Text className="font-inter-regular text-[14px]" style={{ color: colors.muted }}>
              {t('memoryViewer.withPerson', { name: memory.associated_person_name })}
            </Text>
          )}
        </View>
      </ScrollView>
      <View className="px-4 pt-3 pb-3 border-t" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
        {memories.length > 1 ? (
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Action colors={colors} label={t('common:actions.previous')} icon="chevron-back" disabled={index <= 0} onPress={() => setIndex((i) => Math.max(0, i - 1))} />
            </View>
            <View className="flex-1">
              <Action
                colors={colors}
                label={index >= memories.length - 1 ? t('common:actions.close') : t('common:actions.next')}
                icon={index >= memories.length - 1 ? 'checkmark' : 'chevron-forward'}
                primary
                onPress={() => (index >= memories.length - 1 ? navigation.goBack() : setIndex((i) => i + 1))}
              />
            </View>
          </View>
        ) : (
          <Action colors={colors} label={t('common:actions.close')} primary onPress={() => navigation.goBack()} />
        )}
      </View>
    </SafeAreaView>
  );
};
