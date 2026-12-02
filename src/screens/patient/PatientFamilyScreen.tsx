import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HomeHeader } from '../../components/patient/home/HomeHeader';
import { useAuth } from '../../hooks/useAuth';
import { fetchConnectedPeople, type ConnectedPerson } from '../../services/relationshipService';
import { getSocket } from '../../services/socketClient';
import type { PatientStackParams } from '../../types/navigation.types';
import { Action, Avatar, callPerson, isToday, MemoryState, MemoryTile, useMemoryColors, useMemoryPage } from '../../components/memories/MemoryUI';

export const PatientFamilyScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<PatientStackParams>>();
  const focused = useIsFocused();
  const { user } = useAuth();
  const patientId = user?.id || '';
  const colors = useMemoryColors();
  const { width, fontScale } = useWindowDimensions();
  const [peopleState, setPeopleState] = useState<{ patientId: string; people: ConnectedPerson[] }>({ patientId, people: [] });
  const people = peopleState.patientId === patientId ? peopleState.people : [];
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState(false);
  const seq = useRef(0);
  const memory = useMemoryPage(patientId, undefined, 12, focused);

  const loadPeople = useCallback(async () => {
    const request = ++seq.current;
    if (!patientId || !focused) {
      setPeopleLoading(false);
      return;
    }
    setPeopleLoading(true);
    setPeopleError(false);
    try {
      const result = await fetchConnectedPeople({ throwOnError: true });
      if (request === seq.current) setPeopleState({ patientId, people: result });
    } catch {
      if (request === seq.current) setPeopleError(true);
    } finally {
      if (request === seq.current) setPeopleLoading(false);
    }
  }, [patientId, focused]);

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
      void loadPeople();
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
  const cols = width < 360 || fontScale > 1.3 ? 2 : 3;
  const openMemories = (items: typeof today, index: number) =>
    navigation.navigate('PatientMemoryViewerScreen', { memory: items[index], memories: items, initialIndex: index });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={memory.refreshing}
            onRefresh={() => {
              void memory.reload();
              void loadPeople();
            }}
            tintColor={colors.accent}
            colors={[colors.primary]}
          />
        }
      >
        <View className="w-full max-w-[640px] self-center gap-5">
          <HomeHeader patientId={patientId || null} />
          <Text className="font-inter-semibold text-[28px] leading-[36px]" style={{ color: colors.text }}>
            My People
          </Text>
          {peopleLoading && !people.length ? (
            <ActivityIndicator color={colors.accent} />
          ) : peopleError && !people.length ? (
            <MemoryState colors={colors} error subject="people" empty="No people" retry={() => void loadPeople()} />
          ) : !people.length ? (
            <View className="rounded-[20px] border p-5 gap-3" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
              <Text className="font-inter-semibold text-[17px]" style={{ color: colors.text }}>
                Stay connected
              </Text>
              <Text className="font-inter-regular text-[14px] leading-[21px]" style={{ color: colors.muted }}>
                Your connected family and caregivers will appear here.
              </Text>
              <Action colors={colors} label="Connect with family" icon="people-outline" onPress={() => navigation.navigate('PatientConnectFamilyScreen')} />
            </View>
          ) : (
            <View className="gap-3">
              {peopleError && (
                <MemoryState colors={colors} error subject="people" empty="" retry={() => void loadPeople()} />
              )}
              <View className="flex-row flex-wrap justify-between gap-y-4">
                {people.map((person) => {
                  const count = today.filter((m) => m.creator_id === person.id || m.associated_person_id === person.id).length;
                  return (
                    <View key={person.id} className="items-center gap-2" style={{ width: cols === 2 ? '48%' : '31%' }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${person.name}, ${person.relationship}${count ? ', memories today' : ''}`}
                        onPress={() => navigation.navigate('PatientPersonDetailScreen', { person })}
                        className="items-center gap-2 w-full"
                        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                      >
                        <View style={{ borderRadius: 50, borderWidth: 2, borderColor: count ? colors.accent : colors.border, padding: 3 }}>
                          <Avatar name={person.name} uri={person.photoUrl} colors={colors} size={76} />
                        </View>
                        <Text className="font-inter-semibold text-[15px] leading-[20px] text-center" style={{ color: colors.text }}>
                          {person.name}
                        </Text>
                        <Text className="font-inter-regular text-[13px] text-center" style={{ color: colors.muted }}>
                          {person.relationship}
                        </Text>
                        {count > 0 && (
                          <Text className="font-inter-medium text-[12px] text-center" style={{ color: colors.accent }}>
                            Memories today
                          </Text>
                        )}
                      </Pressable>
                      {!!person.phone && <Action colors={colors} label="Call" icon="call-outline" onPress={() => void callPerson(person)} />}
                    </View>
                  );
                })}
              </View>
            </View>
          )}
          <View className="h-px" style={{ backgroundColor: colors.border }} />
          <View className="flex-row items-center justify-between gap-2">
            <Text className="font-inter-semibold text-[20px] leading-[27px] flex-1" style={{ color: colors.text }}>
              Memories
            </Text>
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('PatientMemoriesScreen')} className="min-h-[44px] flex-row items-center gap-1">
              <Text className="font-inter-medium text-[14px]" style={{ color: colors.accent }}>View all</Text>
              <Ionicons name="chevron-forward" size={17} color={colors.accent} />
            </Pressable>
          </View>
          {(memory.loading && !memory.items.length) || memory.error || !memory.items.length ? (
            <MemoryState colors={colors} loading={memory.loading} error={memory.error} empty="Photos, videos and notes from your people will appear here." retry={() => void memory.reload()} />
          ) : (
            <>
              {today.length > 0 && (
                <View className="gap-3">
                  <Text className="font-inter-semibold text-[16px]" style={{ color: colors.text }}>Today</Text>
                  {today.slice(0, 2).map((m, i) => (
                    <MemoryTile key={m.id} memory={m} colors={colors} large onPress={() => openMemories(today, i)} />
                  ))}
                  {today.length > 2 && <Action colors={colors} label="View today’s memories" onPress={() => openMemories(today, 0)} />}
                </View>
              )}
              {earlier.length > 0 && (
                <View className="gap-3">
                  <Text className="font-inter-semibold text-[16px]" style={{ color: colors.text }}>Previous memories</Text>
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
