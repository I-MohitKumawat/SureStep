import React, { useEffect } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { HomeHeader } from '../../components/patient/home/HomeHeader';
import { getSocket } from '../../services/socketClient';
import type { PatientStackParams } from '../../types/navigation.types';
import { Action, Avatar, Back, callPerson, MemoryGrid, MemoryState, useMemoryColors, useMemoryPage } from '../../components/memories/MemoryUI';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientPersonDetailScreen'>;
export const PatientPersonDetailScreen: React.FC<Props> = ({ route, navigation }) => {
  const { person } = route.params;
  const { user } = useAuth();
  const { t } = useAppTranslation(['patient']);
  const focused = useIsFocused();
  const patientId = user?.id || '';
  const colors = useMemoryColors();
  const page = useMemoryPage(patientId, person.id, 12, focused);

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;
    socket.emit('join:patient', patientId);

    const reload = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      void page.reload();
    };

    socket.on('memory:created', reload);
    socket.on('memory:updated', reload);
    socket.on('memory:deleted', reload);
    socket.on('relationship:change', reload);
    socket.on('circle:member_removed', reload);
    socket.on('circle:terminated', reload);

    return () => {
      socket.off('memory:created', reload);
      socket.off('memory:updated', reload);
      socket.off('memory:deleted', reload);
      socket.off('relationship:change', reload);
      socket.off('circle:member_removed', reload);
      socket.off('circle:terminated', reload);
    };
  }, [patientId, page.reload]);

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
          <View className="items-center rounded-[24px] border p-5 gap-3" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
            <Avatar colors={colors} name={person.name} uri={person.photoUrl} size={112} />
            <Text className="font-inter-semibold text-[26px] leading-[34px] text-center" style={{ color: colors.text }}>
              {person.name}
            </Text>
            <Text className="font-inter-regular text-[16px]" style={{ color: colors.muted }}>
              {person.relationship}
            </Text>
            {person.phone ? (
              <View className="w-full">
                <Action colors={colors} primary label={t('patient:memoriesScreen.callName', { name: person.name })} icon="call-outline" onPress={() => void callPerson(person)} />
              </View>
            ) : (
              <Text className="font-inter-regular text-[13px]" style={{ color: colors.muted }}>
                {t('patient:memoriesScreen.phoneUnavailable')}
              </Text>
            )}
          </View>
          <Text className="font-inter-semibold text-[20px]" style={{ color: colors.text }}>
            {t('patient:memoriesScreen.titleWithPerson', { name: person.name })}
          </Text>
          {page.error && page.items.length > 0 && <MemoryState colors={colors} error empty="" retry={() => void page.reload()} />}
          {!page.items.length ? (
            <MemoryState colors={colors} loading={page.loading} error={page.error} empty={t('patient:memoriesScreen.empty')} retry={() => void page.reload()} />
          ) : (
            <MemoryGrid
              colors={colors}
              items={page.items}
              onOpen={(m, i) =>
                navigation.navigate('PatientMemoryViewerScreen', {
                  memory: m,
                  memories: page.items,
                  initialIndex: i,
                })
              }
            />
          )}
          <Action
            colors={colors}
            label={t('patient:memoriesScreen.viewAllMemories')}
            icon="images-outline"
            onPress={() =>
              navigation.navigate('PatientMemoriesScreen', {
                personId: person.id,
                personName: person.name,
              })
            }
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};
