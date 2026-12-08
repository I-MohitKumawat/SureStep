import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeHeader } from '../../components/patient/home/HomeHeader';
import { useAuth } from '../../hooks/useAuth';
import { fetchConnectedPeople, type ConnectedPerson } from '../../services/relationshipService';
import { withUiRequestTimeout } from '../../utils/uiRequestTimeout';
import { getSocket } from '../../services/socketClient';
import type { PatientStackParams } from '../../types/navigation.types';
import { Action, Avatar, callPerson, isToday, MemoryState, MemoryTile, useMemoryColors, useMemoryPage } from '../../components/memories/MemoryUI';
import { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';
import {
  OFFLINE_CACHE_TTLS,
  purgeOfflineCacheForUser,
  readEncryptedUserCache,
  writeEncryptedUserCache,
} from '../../utils/offlineCache';

export const PatientFamilyScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<PatientStackParams>>();
  const focused = useIsFocused();
  const { user, isOfflineMode } = useAuth();
  const { t } = useAppTranslation(['patient', 'common', 'errors']);
  const patientId = user?.id || '';
  const colors = useMemoryColors();
  const [peopleState, setPeopleState] = useState<{ patientId: string; people: ConnectedPerson[] }>({ patientId, people: [] });
  const people = peopleState.patientId === patientId ? peopleState.people.filter(person => person.id !== patientId) : [];
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState(false);
  const seq = useRef(0);
  const activePatientIdRef = useRef(patientId);
  activePatientIdRef.current = patientId;
  const peopleStateRef = useRef(peopleState);
  peopleStateRef.current = peopleState;
  const lastFetchedAtRef = useRef<{ patientId: string; at: number } | null>(null);
  const memory = useMemoryPage(patientId, undefined, 12, focused);

  const loadPeople = useCallback(async (force = false) => {
    const request = ++seq.current;
    const capturedPatientId = patientId;
    if (!capturedPatientId || !focused) {
      setPeopleLoading(false);
      return;
    }

    if (
      !force &&
      lastFetchedAtRef.current?.patientId === capturedPatientId &&
      Date.now() - lastFetchedAtRef.current.at < 4000
    ) {
      setPeopleLoading(false);
      return;
    }

    if (isOfflineMode) {
      const cached = await readEncryptedUserCache<ConnectedPerson[]>(capturedPatientId, 'connected_people');
      if (request !== seq.current || activePatientIdRef.current !== capturedPatientId) return;
      if (cached?.value) {
        setPeopleState({ patientId: capturedPatientId, people: cached.value });
        setPeopleError(false);
      } else {
        setPeopleState({ patientId: capturedPatientId, people: [] });
        setPeopleError(true);
      }
      setPeopleLoading(false);
      return;
    }

    const hasExistingForPatient =
      peopleStateRef.current.patientId === capturedPatientId &&
      peopleStateRef.current.people.length > 0;
    if (!hasExistingForPatient) setPeopleLoading(true);
    setPeopleError(false);
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const result = await withUiRequestTimeout(
        fetchConnectedPeople({ throwOnError: true, signal: controller?.signal }),
        10_000,
        () => controller?.abort(),
      );
      if (request === seq.current && activePatientIdRef.current === capturedPatientId) {
        setPeopleState({ patientId: capturedPatientId, people: result });
        lastFetchedAtRef.current = { patientId: capturedPatientId, at: Date.now() };
        void writeEncryptedUserCache(
          capturedPatientId,
          'connected_people',
          result,
          OFFLINE_CACHE_TTLS.CONNECTED_PEOPLE_MS,
        );
      }
    } catch (e: any) {
      if (request !== seq.current || activePatientIdRef.current !== capturedPatientId) return;
      const httpStatus = e?.response?.status;
      if (httpStatus === 401 || httpStatus === 403) {
        setPeopleState({ patientId: capturedPatientId, people: [] });
        void purgeOfflineCacheForUser(capturedPatientId);
      } else {
        const cached = await readEncryptedUserCache<ConnectedPerson[]>(capturedPatientId, 'connected_people');
        if (request === seq.current && activePatientIdRef.current === capturedPatientId && cached?.value?.length) {
          setPeopleState((prev) =>
            prev.patientId === capturedPatientId && prev.people.length > 0
              ? prev
              : { patientId: capturedPatientId, people: cached.value },
          );
        }
      }
      if (request === seq.current) setPeopleError(true);
    } finally {
      if (request === seq.current) setPeopleLoading(false);
    }
  }, [patientId, focused, isOfflineMode]);

  useEffect(() => {
    void loadPeople();
    return () => {
      seq.current++;
    };
  }, [loadPeople]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;
    socket.emit('join:patient', patientId);

    const onMemoryChanged = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      void memory.reload();
    };
    const onPeopleChanged = () => {
      void loadPeople(true);
      void memory.reload();
    };

    socket.on('memory:created', onMemoryChanged);
    socket.on('memory:updated', onMemoryChanged);
    socket.on('memory:deleted', onMemoryChanged);
    socket.on('relationship:change', onPeopleChanged);
    socket.on('circle:member_removed', onPeopleChanged);
    socket.on('circle:terminated', onPeopleChanged);

    return () => {
      socket.off('memory:created', onMemoryChanged);
      socket.off('memory:updated', onMemoryChanged);
      socket.off('memory:deleted', onMemoryChanged);
      socket.off('relationship:change', onPeopleChanged);
      socket.off('circle:member_removed', onPeopleChanged);
      socket.off('circle:terminated', onPeopleChanged);
    };
  }, [patientId, loadPeople, memory.reload]);

  const today = memory.items.filter(isToday);
  const earlier = memory.items.filter((m) => !isToday(m));
  const openMemories = (items: typeof today, index: number) =>
    navigation.navigate('PatientMemoryViewerScreen', { memory: items[index], memories: items, initialIndex: index });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={memory.refreshing || (peopleLoading && people.length > 0)}
            onRefresh={() => {
              void memory.reload();
              void loadPeople(true);
            }}
            tintColor={colors.accent}
            colors={[colors.primary]}
          />
        }
      >
        <View className="w-full max-w-[640px] self-center gap-5">
          <HomeHeader patientId={patientId || null} />
          <Text className="font-inter-semibold text-[28px]" style={[{ color: colors.text }, getIndicSafeTextStyle(28, { latinRatio: 1.32 })]}>
            {t('patient:people.title')}
          </Text>
          {isOfflineMode && <Text className="font-inter-medium text-sm" style={[{ color: colors.muted }, getIndicSafeTextStyle(14)]}>{t('common:account.offlineBanner')}</Text>}
          {peopleLoading && !people.length ? (
            <ActivityIndicator color={colors.accent} />
          ) : peopleError && !people.length ? (
            <MemoryState colors={colors} error subject={t('patient:people.title')} empty={t('patient:people.emptyTitle')} retry={() => void loadPeople()} />
          ) : !people.length ? (
            <View className="rounded-[20px] border p-5 gap-3" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
              <Text className="font-inter-semibold text-[17px]" style={[{ color: colors.text }, getIndicSafeTextStyle(17)]}>
                {t('patient:people.emptyTitle')}
              </Text>
              <Text className="font-inter-regular text-[14px]" style={[{ color: colors.muted }, getIndicSafeTextStyle(14, { latinRatio: 1.48 })]}>
                {t('patient:people.emptyBody')}
              </Text>
              <Action colors={colors} label={t('patient:people.connectFamily')} icon="people-outline" onPress={() => navigation.navigate('PatientConnectFamilyScreen')} />
            </View>
          ) : (
            <View className="gap-3">
              {peopleError && (
                <View className="rounded-xl p-3 gap-2" style={{ backgroundColor: colors.soft }}>
                  <Text style={[{ color: colors.text }, getIndicSafeTextStyle(14)]}>{t('errors:NETWORK_ERROR')}</Text>
                  <Action colors={colors} label={t('common:actions.retry')} onPress={() => void loadPeople()} />
                </View>
              )}
              <View style={{gap:10}}>
                {people.map(person => {
                  const count = today.filter(m => m.creator_id === person.id || m.associated_person_id === person.id).length;
                  return <View key={person.id} style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:10,padding:12,borderWidth:1,borderColor:colors.border,borderRadius:18,backgroundColor:colors.surface}}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`${person.name}, ${person.relationship}`} onPress={() => navigation.navigate('PatientPersonDetailScreen', {person})} style={{flex:1,minWidth:150,flexDirection:'row',alignItems:'center',gap:12,minHeight:56}}>
                      <Avatar name={person.name} uri={person.photoUrl} colors={colors} size={54}/>
                      <View style={{flex:1,minWidth:0,gap:3}}>
                        <Text className="font-inter-semibold text-[16px]" style={[{color:colors.text}, getIndicSafeTextStyle(16)]}>{person.name}</Text>
                        <Text className="font-inter-regular text-[13px]" style={[{color:colors.muted}, getIndicSafeTextStyle(13)]}>{person.relationship}</Text>
                        {count>0 && <Text className="font-inter-medium text-[12px]" style={[{color:colors.accent}, getIndicSafeTextStyle(12)]}>{t('patient:home.newMemories')}</Text>}
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
                    </Pressable>
                    {!!person.phone && <Action colors={colors} label={t('common:actions.call')} icon="call-outline" onPress={() => void callPerson(person)}/>}
                  </View>;
                })}
              </View>
            </View>
          )}
          <View className="h-px" style={{ backgroundColor: colors.border }} />
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-inter-semibold text-[20px] flex-1" style={[{ color: colors.text }, getIndicSafeTextStyle(20)]}>
              {t('patient:people.memories')}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('PatientMemoriesScreen')} className="min-h-[44px] flex-row items-center gap-1">
              <Text className="font-inter-medium text-[14px]" style={[{ color: colors.accent }, getIndicSafeTextStyle(14)]}>{t('common:actions.viewAll')}</Text>
              <Ionicons name="chevron-forward" size={17} color={colors.accent} />
            </Pressable>
          </View>
          {(memory.loading && !memory.items.length) || (!memory.items.length) ? (
            <MemoryState colors={colors} loading={memory.loading} error={memory.error} empty={t('patient:memories.emptyBody')} retry={() => void memory.reload()} />
          ) : (
            <>
              {memory.error && (
                <MemoryState colors={colors} error subject={t('patient:memories.title')} empty="" retry={() => void memory.reload()} />
              )}
              {today.length > 0 && (
                <View className="gap-3">
                  <Text className="font-inter-semibold text-[16px]" style={[{ color: colors.text }, getIndicSafeTextStyle(16)]}>{t('common:time.today')}</Text>
                  {today.slice(0, 2).map((m, i) => (
                    <MemoryTile key={m.id} memory={m} colors={colors} large onPress={() => openMemories(today, i)} />
                  ))}
                  {today.length > 2 && <Action colors={colors} label={t('patient:people.viewAllMemories')} onPress={() => openMemories(today, 0)} />}
                </View>
              )}
              {earlier.length > 0 && (
                <View className="gap-3">
                  <Text className="font-inter-semibold text-[16px]" style={[{ color: colors.text }, getIndicSafeTextStyle(16)]}>{t('patient:memories.title')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                    {earlier.map((m, i) => (
                      <View key={m.id} style={{ width: 176 }}>
                        <MemoryTile memory={m} colors={colors} onPress={() => openMemories(earlier, i)} />
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};
