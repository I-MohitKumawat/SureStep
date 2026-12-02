import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PatientStackParams } from '../../types/navigation.types';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { useAuth } from '../../hooks/useAuth';
import {
  fetchPatientActivityHistory,
  resolveActivityHistoryLabel,
  type ActivityAttemptRecord,
} from '../../services/activityService';
import {
  ActivityButton,
  ActivityHeader,
  ActivityPanel,
  ActivityText,
  useActivityPalette,
} from '../../components/activities/ActivityUI';

type Props = NativeStackScreenProps<PatientStackParams, 'ActivityReportsScreen'>;

export const ActivityReportsScreen: React.FC<Props> = ({ navigation }) => {
  const p = useActivityPalette();
  const { user, status } = useAuth();
  const patientId = status === 'authenticated' && user?.id ? user.id : null;
  const focused = useIsFocused();

  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    owner: string;
    rows: ActivityAttemptRecord[];
    loading: boolean;
    loadingMore: boolean;
    error: boolean;
    hasMore: boolean;
    nextCursor: string | null;
  }>({
    owner: '',
    rows: [],
    loading: true,
    loadingMore: false,
    error: false,
    hasMore: false,
    nextCursor: null,
  });

  const seqRef = useRef(0);
  const refresh = useCallback(() => setRevision((n) => n + 1), []);

  useEffect(() => {
    if (!patientId || !focused) return;

    const controller = new AbortController();
    const requestSeq = ++seqRef.current;

    setState((s) => ({
      owner: patientId,
      rows: s.owner === patientId ? s.rows : [],
      loading: true,
      loadingMore: false,
      error: false,
      hasMore: s.owner === patientId ? s.hasMore : false,
      nextCursor: s.owner === patientId ? s.nextCursor : null,
    }));

    fetchPatientActivityHistory(patientId, { limit: 20, signal: controller.signal })
      .then((res) => {
        if (requestSeq !== seqRef.current || controller.signal.aborted) return;
        setState({
          owner: patientId,
          rows: res.activities,
          loading: false,
          loadingMore: false,
          error: false,
          hasMore: res.has_more,
          nextCursor: res.next_cursor,
        });
      })
      .catch(() => {
        if (requestSeq !== seqRef.current || controller.signal.aborted) return;
        setState((s) => ({
          ...s,
          owner: patientId,
          loading: false,
          loadingMore: false,
          error: true,
        }));
      });

    return () => {
      controller.abort();
    };
  }, [patientId, focused, revision]);

  const loadMore = useCallback(() => {
    if (!patientId || state.owner !== patientId || !state.hasMore || !state.nextCursor || state.loadingMore) {
      return;
    }
    const requestSeq = seqRef.current;
    const cursor = state.nextCursor;
    setState((s) => ({ ...s, loadingMore: true }));

    fetchPatientActivityHistory(patientId, { limit: 20, cursor })
      .then((res) => {
        if (requestSeq !== seqRef.current) return;
        setState((s) => {
          const seen = new Set(s.rows.map((r) => r.id));
          const merged = [...s.rows, ...res.activities.filter((r) => !seen.has(r.id))];
          return {
            ...s,
            rows: merged,
            loadingMore: false,
            hasMore: res.has_more,
            nextCursor: res.next_cursor,
          };
        });
      })
      .catch(() => {
        if (requestSeq !== seqRef.current) return;
        setState((s) => ({ ...s, loadingMore: false, error: true }));
      });
  }, [patientId, state.owner, state.hasMore, state.nextCursor, state.loadingMore]);

  const current =
    state.owner === patientId
      ? state
      : {
          owner: '',
          rows: [],
          loading: true,
          loadingMore: false,
          error: false,
          hasMore: false,
          nextCursor: null,
        };

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      style={{ backgroundColor: p.bg, paddingHorizontal: 16, paddingVertical: 8 }}
    >
      <ActivityHeader title="Activity history" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ gap: 14, paddingVertical: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={current.loading && !!patientId}
            onRefresh={refresh}
            tintColor={p.accent}
            colors={['#0E7A67']}
          />
        }
      >
        <ActivityText kind="small">
          Your recorded activities. These are not health or memory scores.
        </ActivityText>

        {!patientId ? (
          <ActivityPanel>
            <ActivityText>Sign in to view your history.</ActivityText>
          </ActivityPanel>
        ) : current.loading && current.rows.length === 0 ? (
          <ActivityIndicator color={p.accent} />
        ) : null}

        {current.error && (
          <ActivityPanel>
            <ActivityText>Unable to load your history.</ActivityText>
            <ActivityButton label="Try again" onPress={refresh} />
          </ActivityPanel>
        )}

        {!current.loading && !current.error && patientId && current.rows.length === 0 && (
          <ActivityPanel>
            <ActivityText kind="heading">No recorded activities yet</ActivityText>
            <ActivityText>Saved activities will appear here.</ActivityText>
            <ActivityButton label="Back to activities" secondary onPress={() => navigation.goBack()} />
          </ActivityPanel>
        )}

        {current.rows.map((row) => {
          const date = row.completed_at ?? row.created_at;
          const parsed = date ? new Date(date) : null;
          return (
            <ActivityPanel key={row.id}>
              <View className="flex-row justify-between items-start gap-3">
                <View className="flex-1 gap-1">
                  <ActivityText kind="heading">{resolveActivityHistoryLabel(row)}</ActivityText>
                  {parsed && !Number.isNaN(parsed.getTime()) && (
                    <ActivityText kind="small">{parsed.toLocaleDateString()}</ActivityText>
                  )}
                </View>
                <ActivityText kind="small">
                  {row.completed === true
                    ? 'Completed'
                    : row.completed === false
                      ? 'Ended early'
                      : 'Recorded'}
                </ActivityText>
              </View>
              {typeof row.duration_seconds === 'number' && row.duration_seconds >= 0 && (
                <ActivityText kind="small">
                  {Math.floor(row.duration_seconds / 60)} min {row.duration_seconds % 60} sec
                </ActivityText>
              )}
            </ActivityPanel>
          );
        })}

        {current.hasMore && !current.error && (
          <ActivityButton
            label={current.loadingMore ? 'Loading...' : 'Show older'}
            secondary
            disabled={current.loadingMore}
            onPress={loadMore}
          />
        )}
      </ScrollView>
    </ScreenContainer>
  );
};
