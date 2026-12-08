import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, ScrollView, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { getActivityById } from '../../activities/activityData';
import {
  ActivityButton,
  ActivityHeader,
  ActivityPanel,
  ActivitySymbol,
  ActivityText,
  activityCopy,
  useActivityPalette,
} from '../../components/activities/ActivityUI';
import { useAuth } from '../../hooks/useAuth';
import {
  createClientSessionId,
  recordPatientActivityAttempt,
  resolveActivityDescriptor,
  type ActivityCompletionMeta,
} from '../../services/activityService';
import { MemoryMatchGame } from '../../games/MemoryMatchGame';
import { PicturePuzzleGame } from '../../games/PicturePuzzleGame';
import { WordFinderGame } from '../../games/WordFinderGame';
import { MusicListenActivity } from '../../activities/relaxing/MusicListenActivity';
import { NatureSoundsActivity } from '../../activities/relaxing/NatureSoundsActivity';
import { GratitudeActivity } from '../../activities/relaxing/GratitudeActivity';
import { ChairMarchExercise } from '../../activities/workout/ChairMarchExercise';
import { ArmCirclesExercise } from '../../activities/workout/ArmCirclesExercise';
import { NeckRollsExercise } from '../../activities/workout/NeckRollsExercise';
import type { GameProps } from '../../games/gameProps';
import type { PatientStackParams } from '../../types/navigation.types';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<PatientStackParams, 'ActivityPlayScreen'>;

const GAMES: Record<string, React.ComponentType<GameProps>> = {
  'memory-match': MemoryMatchGame,
  'word-search': WordFinderGame,
  'jigsaw-puzzle': PicturePuzzleGame,
  'music-listen': MusicListenActivity,
  'breathing-exercise': NatureSoundsActivity,
  'meditation': GratitudeActivity,
  'sit-and-step': ChairMarchExercise,
  'spin-and-strengthen': ArmCirclesExercise,
  'neck-relief': NeckRollsExercise,
};

export const ActivityPlayScreen: React.FC<Props> = ({ navigation, route }) => {
  const { t } = useAppTranslation('patient');
  const p = useActivityPalette();
  const focused = useIsFocused();
  const { user, status } = useAuth();
  const patientId = status === 'authenticated' && user?.id ? user.id : '';

  const id = route.params.activityId;
  const a = getActivityById(id);
  const Game = GAMES[id];

  const [done, setDone] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [appPaused, setAppPaused] = useState(false);
  const [run, setRun] = useState(0);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const finalized = useRef(false);
  const started = useRef(Date.now());
  const sessionIdRef = useRef(createClientSessionId());
  const metaRef = useRef<ActivityCompletionMeta>({});
  const lastCompletedDurationRef = useRef(0);
  const lastCompletedMetaRef = useRef<ActivityCompletionMeta | undefined>(undefined);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppPaused(nextState !== 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // Reset attempt state if signed-in account or activity changes
    finalized.current = false;
    started.current = Date.now();
    sessionIdRef.current = createClientSessionId();
    metaRef.current = {};
    setDone(false);
    setExitOpen(false);
    setSaveStatus('idle');
    setRun((n) => n + 1);
  }, [id, patientId]);

  const navigateBackToActivities = useCallback(() => {
    navigation.navigate('PatientTabs', { screen: 'ActivitiesTab' });
  }, [navigation]);

  const persistAttempt = useCallback(
    async (
      completed: boolean,
      durationSeconds: number,
      explicitMeta?: ActivityCompletionMeta,
    ) => {
      if (!patientId || !a) return;

      const mergedMeta: ActivityCompletionMeta = {
        ...metaRef.current,
        ...explicitMeta,
        metrics: {
          ...(metaRef.current.metrics ?? {}),
          ...(explicitMeta?.metrics ?? {}),
          ...(completed ? {} : { exit_reason: 'voluntary_exit' }),
        },
      };
      const descriptor = resolveActivityDescriptor(id, mergedMeta);

      if (mountedRef.current) {
        setSaveStatus('saving');
      }

      try {
        await recordPatientActivityAttempt(patientId, {
          activityId: id,
          activityType: descriptor.activityType,
          variant: descriptor.variant,
          clientSessionId: sessionIdRef.current,
          durationSeconds,
          completed,
          metrics: mergedMeta.metrics,
        });
        if (mountedRef.current) {
          setSaveStatus('saved');
        }
      } catch {
        if (mountedRef.current) {
          setSaveStatus('error');
        }
      }
    },
    [patientId, a, id],
  );

  const complete = useCallback(
    (_score?: number, completionMeta?: ActivityCompletionMeta) => {
      if (finalized.current) return;
      finalized.current = true;
      const duration = Math.max(0, Math.round((Date.now() - started.current) / 1000));
      lastCompletedDurationRef.current = duration;
      lastCompletedMetaRef.current = completionMeta;
      setDone(true);
      void persistAttempt(true, duration, completionMeta);
    },
    [persistAttempt],
  );

  const retrySaveCompletion = useCallback(() => {
    if (!done) return;
    void persistAttempt(true, lastCompletedDurationRef.current, lastCompletedMetaRef.current);
  }, [done, persistAttempt]);

  const leaveWithOptionalExitRecord = useCallback(() => {
    setExitOpen(false);
    if (!finalized.current && a && patientId) {
      finalized.current = true;
      const duration = Math.max(0, Math.round((Date.now() - started.current) / 1000));
      void persistAttempt(false, duration);
    }
    navigateBackToActivities();
  }, [a, patientId, persistAttempt, navigateBackToActivities]);

  const restart = useCallback(() => {
    finalized.current = false;
    started.current = Date.now();
    sessionIdRef.current = createClientSessionId();
    metaRef.current = {};
    setDone(false);
    setSaveStatus('idle');
    setRun((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (done || !a || !Game) {
        navigateBackToActivities();
        return true;
      }
      if (exitOpen) {
        setExitOpen(false);
        return true;
      }
      setExitOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [focused, done, a, Game, exitOpen, navigateBackToActivities]);

  const isGamePaused = exitOpen || !focused || appPaused;

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      style={{ backgroundColor: p.bg, paddingHorizontal: 16, paddingVertical: 8 }}
    >
      <ActivityHeader
        title={a ? activityCopy(a).title : t('activityPlay.fallbackTitle')}
        onBack={() => (done || !a || !Game ? navigateBackToActivities() : setExitOpen(true))}
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 16, gap: 18 }}>
        {!a || !Game ? (
          <ActivityPanel>
            <ActivityText>{t('activityPlay.unavailable')}</ActivityText>
            <ActivityButton label={t('activityPlay.backToActivities')} onPress={navigateBackToActivities} />
          </ActivityPanel>
        ) : done ? (
          <ActivityPanel style={{ alignItems: 'center', padding: 24 }}>
            <ActivitySymbol activity={a} large />
            <ActivityText kind="title" center>
              {t('activityPlay.wellDone')}
            </ActivityText>
            <ActivityText center>{t('activityPlay.thankYou')}</ActivityText>
            {saveStatus === 'saving' && (
              <ActivityText kind="small" center>
                {t('activityPlay.recording')}
              </ActivityText>
            )}
            {saveStatus === 'error' && (
              <View className="w-full gap-2">
                <ActivityText kind="small" center>
                  {t('activityPlay.saveError')}
                </ActivityText>
                <ActivityButton label={t('activityPlay.retrySave')} secondary onPress={retrySaveCompletion} />
              </View>
            )}
            <View className="w-full gap-3">
              <ActivityButton label={t('activityPlay.backToActivities')} onPress={navigateBackToActivities} />
              <ActivityButton label={t('activityPlay.playAgain')} secondary onPress={restart} />
            </View>
          </ActivityPanel>
        ) : (
          <>
            <ActivityText kind="small" center>
              {t('activityPlay.noTimeLimit')}
            </ActivityText>
            <Game
              key={run}
              paused={isGamePaused}
              onDone={complete}
              onScoreUpdate={() => undefined}
              onProgressMeta={(meta) => {
                metaRef.current = {
                  ...metaRef.current,
                  ...meta,
                  metrics: { ...(metaRef.current.metrics ?? {}), ...(meta.metrics ?? {}) },
                };
              }}
            />
            <ActivityButton label={t('activityPlay.finishForNow')} secondary onPress={() => setExitOpen(true)} />
          </>
        )}
      </ScrollView>

      <Modal visible={exitOpen} transparent animationType="fade" onRequestClose={() => setExitOpen(false)}>
        <View className="flex-1 justify-center p-5" style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <ActivityPanel>
            <ActivityText kind="title">{t('activityPlay.finishTitle')}</ActivityText>
            <ActivityText>{t('activityPlay.finishBody')}</ActivityText>
            <ActivityButton label={t('activityPlay.continueActivity')} onPress={() => setExitOpen(false)} />
            <ActivityButton
              label={t('activityPlay.backToActivities')}
              secondary
              onPress={leaveWithOptionalExitRecord}
            />
          </ActivityPanel>
        </View>
      </Modal>
    </ScreenContainer>
  );
};
