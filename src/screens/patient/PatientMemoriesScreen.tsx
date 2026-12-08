import React, { useEffect, useRef } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeHeader } from '../../components/patient/home/HomeHeader';
import { useAuth } from '../../hooks/useAuth';
import { markMemoriesViewed } from '../../services/memoryService';
import { getSocket } from '../../services/socketClient';
import type { PatientStackParams } from '../../types/navigation.types';
import { Action, Back, isToday, MemoryGrid, MemoryState, useMemoryColors, useMemoryPage } from '../../components/memories/MemoryUI';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientMemoriesScreen'>;
export const PatientMemoriesScreen: React.FC<Props> = ({ route, navigation }) => {
  const { user } = useAuth();
  const { t } = useAppTranslation(['patient', 'common']);
  const patientId = user?.id || '';
  const focused = useIsFocused();
  const colors = useMemoryColors();
  const { personId, personName } = route.params || {};
  const page = useMemoryPage(patientId, personId, 24, focused);
  const markedOnceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!focused || !patientId || personId) return;
    if (!page.loading && !page.error && markedOnceRef.current !== patientId) {
      markedOnceRef.current = patientId;
      void markMemoriesViewed(patientId).catch(() => {
        markedOnceRef.current = null;
      });
    }
  }, [focused, patientId, personId, page.loading, page.error]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;
    socket.emit('join:patient', patientId);

    const reloadOnChange = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      markedOnceRef.current = null;
      void page.reload();
    };

    socket.on('memory:created', reloadOnChange);
    socket.on('memory:updated', reloadOnChange);
    socket.on('memory:deleted', reloadOnChange);
    socket.on('circle:member_removed', reloadOnChange);
    socket.on('circle:terminated', reloadOnChange);

    return () => {
      socket.off('memory:created', reloadOnChange);
      socket.off('memory:updated', reloadOnChange);
      socket.off('memory:deleted', reloadOnChange);
      socket.off('circle:member_removed', reloadOnChange);
      socket.off('circle:terminated', reloadOnChange);
    };
  }, [patientId, page.reload]);

  const today = page.items.filter(isToday);
  const earlier = page.items.filter((m) => !isToday(m));

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={page.refreshing}
            onRefresh={() => void page.reload()}
            tintColor={colors.accent}
            colors={[colors.primary]}
          />
        }
      >
        <View className="w-full max-w-[640px] self-center gap-4">
          <HomeHeader patientId={patientId || null} />
          <Back colors={colors} onPress={() => navigation.goBack()} />
          <Text className="font-inter-semibold text-[27px] leading-[35px]" style={{ color: colors.text }}>
            {personName ? t('patient:memoriesScreen.titleWithPerson', { name: personName }) : t('patient:memoriesScreen.title')}
          </Text>
          {page.error && page.items.length > 0 && <MemoryState colors={colors} error empty="" retry={() => void page.reload()} />}
          {!page.items.length ? (
            <MemoryState colors={colors} loading={page.loading} error={page.error} empty={t('patient:memoriesScreen.empty')} retry={() => void page.reload()} />
          ) : (
            <>
              {[
                { key: 'today', label: t('patient:memoriesScreen.todayGroup'), items: today },
                { key: 'earlier', label: t('patient:memoriesScreen.earlierGroup'), items: earlier },
              ].map(
                (group) =>
                  group.items.length > 0 && (
                    <View key={group.key} className="gap-3">
                      <Text className="font-inter-semibold text-[18px]" style={{ color: colors.text }}>
                        {group.label}
                      </Text>
                      <MemoryGrid
                        items={group.items}
                        colors={colors}
                        onOpen={(m, i) =>
                          navigation.navigate('PatientMemoryViewerScreen', {
                            memory: m,
                            memories: group.items,
                            initialIndex: i,
                          })
                        }
                      />
                    </View>
                  ),
              )}
            </>
          )}
          {page.hasMore && (
            <Action
              colors={colors}
              label={page.moreLoading ? t('common:loading') : t('patient:memoriesScreen.seeMore')}
              disabled={page.moreLoading || page.refreshing || page.loading}
              onPress={page.loadMore}
            />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};
