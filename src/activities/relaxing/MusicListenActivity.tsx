import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import { ActivityPanel, ActivityButton, ActivityText } from '../../components/activities/ActivityUI';
import { useAppTranslation } from '../../i18n';
import type { GameProps } from '../../games/gameProps';

function buildWavBytes(notes: { hz: number; dur: number }[]): Uint8Array {
  const SR = 11025;
  const totalSamples = notes.reduce((s, n) => s + Math.floor(SR * n.dur), 0);
  const dataSize = totalSamples * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const ws = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  ws(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  ws(8, 'WAVE');
  ws(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SR, true);
  view.setUint32(28, SR * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ws(36, 'data');
  view.setUint32(40, dataSize, true);

  let off = 44;
  for (const { hz, dur } of notes) {
    const n = Math.floor(SR * dur);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const env = Math.min(1, Math.min(t / 0.03, (dur - t) / 0.1));
      const s = Math.round(
        (Math.sin(2 * Math.PI * hz * t) * 0.72 + Math.sin(4 * Math.PI * hz * t) * 0.14) *
          env *
          26000,
      );
      view.setInt16(off, s, true);
      off += 2;
    }
  }
  return new Uint8Array(buf);
}

async function createPlayableWavUri(
  notes: { hz: number; dur: number }[],
  fileId: string,
): Promise<{ uri: string; isObjectUrl: boolean }> {
  const bytes = buildWavBytes(notes);

  if (Platform.OS === 'web' || !(FileSystem as any)?.cacheDirectory) {
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: 'audio/wav' });
      return { uri: URL.createObjectURL(blob), isObjectUrl: true };
    }
    const CHUNK = 3072;
    let b64Fallback = '';
    for (let i = 0; i < bytes.length; i += CHUNK) {
      b64Fallback += btoa(String.fromCharCode(...Array.from(bytes.subarray(i, i + CHUNK))));
    }
    return { uri: `data:audio/wav;base64,${b64Fallback}`, isObjectUrl: false };
  }

  const CHUNK = 3072;
  let b64 = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    b64 += btoa(String.fromCharCode(...Array.from(bytes.subarray(i, i + CHUNK))));
  }
  const path = `${(FileSystem as any).cacheDirectory}surestep_${fileId}.wav`;
  await (FileSystem as any).writeAsStringAsync(path, b64, {
    encoding: (FileSystem as any).EncodingType.Base64,
  });
  return { uri: path, isObjectUrl: false };
}

type Song = {
  id: string;
  title: string;
  description: string;
  icon: string;
  colour: string;
  notes: { hz: number; dur: number }[];
};

const SONGS: Song[] = [
  {
    id: 'morning-peace',
    title: 'Morning Peace',
    description: 'Soft C-major lullaby',
    icon: '🌅',
    colour: '#C4B5FD',
    notes: [
      { hz: 261, dur: 0.6 },
      { hz: 329, dur: 0.6 },
      { hz: 392, dur: 0.6 },
      { hz: 440, dur: 0.8 },
      { hz: 392, dur: 0.5 },
      { hz: 329, dur: 0.5 },
      { hz: 261, dur: 0.6 },
      { hz: 294, dur: 0.6 },
      { hz: 261, dur: 1.0 },
    ],
  },
  {
    id: 'ocean-breeze',
    title: 'Ocean Breeze',
    description: 'Gentle A-minor waves',
    icon: '🌊',
    colour: '#67E8F9',
    notes: [
      { hz: 220, dur: 0.7 },
      { hz: 261, dur: 0.5 },
      { hz: 329, dur: 0.7 },
      { hz: 440, dur: 0.9 },
      { hz: 392, dur: 0.5 },
      { hz: 329, dur: 0.5 },
      { hz: 261, dur: 0.7 },
      { hz: 220, dur: 1.0 },
    ],
  },
  {
    id: 'lullaby',
    title: 'Gentle Lullaby',
    description: 'Warm G-major melody',
    icon: '🌙',
    colour: '#FCD34D',
    notes: [
      { hz: 392, dur: 0.5 },
      { hz: 440, dur: 0.5 },
      { hz: 493, dur: 0.6 },
      { hz: 587, dur: 0.8 },
      { hz: 493, dur: 0.5 },
      { hz: 440, dur: 0.5 },
      { hz: 392, dur: 0.6 },
      { hz: 392, dur: 1.0 },
    ],
  },
];

export function MusicListenActivity({ onDone, onScoreUpdate, onProgressMeta, paused }: GameProps) {
  const { t } = useAppTranslation('patient');
  const [selected, setSelected] = useState<Song | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const soundRef = useRef<Audio.Sound | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // Ignore cleanup failure
      }
      objectUrlRef.current = null;
    }
  }, []);

  const stop = useCallback(async () => {
    generation.current += 1;
    const sound = soundRef.current;
    soundRef.current = null;
    revokeObjectUrl();
    if (mounted.current) {
      setPlaying(false);
      setBusy(false);
    }
    if (sound) {
      try {
        await sound.stopAsync();
      } catch {
        // Sound may already be stopped
      }
      try {
        await sound.unloadAsync();
      } catch {
        // Ignore unload cleanup failure
      }
    }
  }, [revokeObjectUrl]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void stop();
    };
  }, [stop]);

  useEffect(() => {
    if (paused) void stop();
  }, [paused, stop]);

  const play = async () => {
    if (!selected || pausedRef.current || busy) return;
    await stop();
    if (!mounted.current || pausedRef.current) return;

    const id = ++generation.current;
    setBusy(true);
    setError(false);

    try {
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });
      const prepared = await createPlayableWavUri(selected.notes, selected.id);
      if (prepared.isObjectUrl) {
        objectUrlRef.current = prepared.uri;
      }
      if (!mounted.current || pausedRef.current || id !== generation.current) {
        revokeObjectUrl();
        return;
      }
      const { sound } = await Audio.Sound.createAsync(
        { uri: prepared.uri },
        { shouldPlay: false, isLooping: true },
      );
      if (!mounted.current || pausedRef.current || id !== generation.current) {
        await sound.unloadAsync();
        revokeObjectUrl();
        return;
      }
      soundRef.current = sound;
      await sound.playAsync();
      if (mounted.current && id === generation.current) {
        setPlaying(true);
      }
    } catch {
      revokeObjectUrl();
      if (mounted.current && id === generation.current) {
        setError(true);
      }
    } finally {
      if (mounted.current && id === generation.current) {
        setBusy(false);
      }
    }
  };

  return (
    <ActivityPanel>
      <ActivityText kind="heading">{t('activitiesPlay.chooseMelody')}</ActivityText>
      {SONGS.map((song) => {
        const songTitle = t(`activitiesPlay.songs.${song.id}` as any, { defaultValue: song.title });
        return (
        <ActivityButton
          key={song.id}
          label={songTitle + (selected?.id === song.id ? t('activitiesPlay.selectedSuffix') : '')}
          secondary={selected?.id !== song.id}
          disabled={paused || busy}
          onPress={() => {
            void stop();
            setSelected(song);
            setError(false);
            onProgressMeta?.({
              activityType: 'MUSIC_LISTEN',
              variant: song.id,
              metrics: { melody: song.id },
            });
          }}
        />
        );
      })}

      {selected && (
        <View className="gap-3">
          <ActivityText center>
            {playing
              ? t('activitiesPlay.nowPlaying')
              : t(`activitiesPlay.songs.${selected.id}` as any, { defaultValue: selected.title })}
          </ActivityText>
          <ActivityButton
            label={
              busy
                ? t('activitiesPlay.preparingAudio')
                : playing
                  ? t('activitiesPlay.stopMusic')
                  : t('activitiesPlay.playMusic')
            }
            icon={playing ? 'pause-outline' : 'play-outline'}
            disabled={paused || busy}
            onPress={() => {
              if (playing) void stop();
              else void play();
            }}
          />
          {error && <ActivityText>{t('activitiesPlay.playMusicError')}</ActivityText>}
          <ActivityButton
            label={t('activitiesPlay.doneListening')}
            secondary
            disabled={paused || busy}
            onPress={() => {
              void stop();
              onScoreUpdate(100);
              onDone(100, {
                activityType: 'MUSIC_LISTEN',
                variant: selected.id,
                metrics: { melody: selected.id },
              });
            }}
          />
        </View>
      )}
    </ActivityPanel>
  );
}
