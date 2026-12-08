import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { ActivityButton, ActivityPanel, ActivityText, useActivityPalette } from '../components/activities/ActivityUI';
import { AuthorizedMemoryImage } from '../components/memories/AuthorizedMemoryMedia';
import { useAuth } from '../hooks/useAuth';
import {
  loadAuthorizedFamiliarPortraits,
  type FamiliarPersonCard,
} from '../services/activityService';
import { useAppTranslation } from '../i18n';
import type { GameProps } from './gameProps';

const sets = {
  Fruit: ['🍎', '🍌', '🍇', '🍊'],
  Animals: ['🐱', '🐶', '🐦', '🐢'],
  Shapes: ['●', '■', '▲', '◆'],
};

type PresetSetName = keyof typeof sets;
type ModeKind = PresetSetName | 'Family photos';

type Tile = {
  id: number;
  pairKey: string;
  faceKind: 'symbol' | 'portrait' | 'name';
  value: string;
  person?: FamiliarPersonCard;
  matched: boolean;
  open: boolean;
};

const names: Record<string, string> = {
  '🍎': 'apple',
  '🍌': 'banana',
  '🍇': 'grapes',
  '🍊': 'orange',
  '🐱': 'cat',
  '🐶': 'dog',
  '🐦': 'bird',
  '🐢': 'turtle',
  '●': 'circle',
  '■': 'square',
  '▲': 'triangle',
  '◆': 'diamond',
};

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makePresetTiles(set: PresetSetName): Tile[] {
  const values = shuffleArray([...sets[set], ...sets[set]]);
  return values.map((value, id) => ({
    id,
    pairKey: value,
    faceKind: 'symbol',
    value,
    matched: false,
    open: false,
  }));
}

function makeFamilyTiles(people: FamiliarPersonCard[]): Tile[] {
  const cards: Array<Omit<Tile, 'id'>> = [];
  for (const person of people) {
    cards.push({
      pairKey: person.personId,
      faceKind: 'portrait',
      value: person.name,
      person,
      matched: false,
      open: false,
    });
    cards.push({
      pairKey: person.personId,
      faceKind: 'name',
      value: person.name,
      person,
      matched: false,
      open: false,
    });
  }
  return shuffleArray(cards).map((card, id) => ({ ...card, id }));
}

export function MemoryMatchGame({ onDone, onScoreUpdate, onProgressMeta, paused }: GameProps) {
  const { t } = useAppTranslation('patient');
  const p = useActivityPalette();
  const { width } = useWindowDimensions();
  const { user, status } = useAuth();
  const patientId = status === 'authenticated' && user?.id ? user.id : '';

  const [kind, setKind] = useState<ModeKind | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [feedbackState, setFeedbackState] = useState<{ kind: 'match'; name?: string } | { kind: 'retry' } | null>(null);
  const [familyLoading, setFamilyLoading] = useState(false);
  const [familyError, setFamilyError] = useState(false);
  const [familyPeople, setFamilyPeople] = useState<FamiliarPersonCard[]>([]);

  const state = useRef<Tile[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const locked = useRef(false);
  const done = useRef(false);
  const loadSeq = useRef(0);

  const clear = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    locked.current = false;
  }, []);

  useEffect(() => {
    return () => {
      loadSeq.current += 1;
      clear();
    };
  }, [clear]);

  useEffect(() => {
    // Discard stale family portraits when account changes
    setFamilyPeople([]);
    if (kind === 'Family photos') {
      clear();
      setKind(null);
      setTiles([]);
    }
  }, [patientId, clear]);

  const update = (next: Tile[]) => {
    state.current = next;
    setTiles(next);
  };

  const startPreset = (k: PresetSetName) => {
    clear();
    done.current = false;
    setKind(k);
    setFeedbackState(null);
    const nextTiles = makePresetTiles(k);
    update(nextTiles);
    onProgressMeta?.({
      activityType: 'MEMORY_MATCH',
      variant: k,
      metrics: { card_set: k, pairs_count: 4 },
    });
  };

  const startFamily = async () => {
    clear();
    done.current = false;
    setKind('Family photos');
    setFeedbackState(null);
    setFamilyError(false);

    if (!patientId) {
      setFamilyPeople([]);
      setFamilyLoading(false);
      setTiles([]);
      return;
    }

    const seq = ++loadSeq.current;
    setFamilyLoading(true);
    try {
      const eligible = await loadAuthorizedFamiliarPortraits(patientId);
      if (seq !== loadSeq.current) return;
      setFamilyPeople(eligible);
      if (eligible.length >= 2) {
        update(makeFamilyTiles(eligible));
        onProgressMeta?.({
          activityType: 'PHOTO_MATCH',
          variant: 'family-photos',
          metrics: { card_set: 'family-photos', pairs_count: eligible.length },
        });
      } else {
        update([]);
      }
    } catch {
      if (seq !== loadSeq.current) return;
      setFamilyError(true);
      update([]);
    } finally {
      if (seq === loadSeq.current) {
        setFamilyLoading(false);
      }
    }
  };

  const tap = (id: number) => {
    if (paused || locked.current || done.current) return;
    const tile = state.current.find((t) => t.id === id);
    if (!tile || tile.open || tile.matched) return;

    let next = state.current.map((t) => (t.id === id ? { ...t, open: true } : t));
    const pair = next.filter((t) => t.open && !t.matched);

    if (pair.length === 2) {
      if (pair[0].pairKey === pair[1].pairKey) {
        next = next.map((t) => (pair.some((x) => x.id === t.id) ? { ...t, matched: true } : t));
        const matchedName = pair[0].person?.name;
        setFeedbackState({ kind: 'match', name: matchedName });
        update(next);
        const totalPairs = Math.max(1, next.length / 2);
        onScoreUpdate(Math.round(100 / totalPairs));
        if (next.every((t) => t.matched)) {
          done.current = true;
          if (kind === 'Family photos') {
            onDone(100, {
              activityType: 'PHOTO_MATCH',
              variant: 'family-photos',
              metrics: { card_set: 'family-photos', pairs_count: totalPairs },
            });
          } else if (kind) {
            onDone(100, {
              activityType: 'MEMORY_MATCH',
              variant: kind,
              metrics: { card_set: kind, pairs_count: totalPairs },
            });
          } else {
            onDone(100);
          }
        }
        return;
      }

      locked.current = true;
      setFeedbackState({ kind: 'retry' });
      timer.current = setTimeout(() => {
        update(state.current.map((t) => (t.matched ? t : { ...t, open: false })));
        locked.current = false;
        timer.current = null;
      }, 1000);
    }

    update(next);
  };

  if (!kind) {
    return (
      <ActivityPanel>
        <ActivityText kind="heading">{t('activitiesPlay.memoryChooseCards')}</ActivityText>
        <ActivityButton
          key="Family photos"
          label={t('activitiesPlay.familyPhotos')}
          secondary
          onPress={() => void startFamily()}
          disabled={paused}
        />
        {(Object.keys(sets) as PresetSetName[]).map((k) => (
          <ActivityButton
            key={k}
            label={t(`activitiesPlay.sets.${k}` as any)}
            secondary
            onPress={() => startPreset(k)}
            disabled={paused}
          />
        ))}
      </ActivityPanel>
    );
  }

  if (kind === 'Family photos' && familyLoading) {
    return (
      <ActivityPanel style={{ alignItems: 'center', padding: 24 }}>
        <ActivityIndicator color={p.accent} />
        <ActivityText center>{t('activitiesPlay.loadingFamilyPhotos')}</ActivityText>
        <ActivityButton
          label={t('activitiesPlay.chooseDifferentCards')}
          secondary
          disabled={paused}
          onPress={() => {
            loadSeq.current += 1;
            clear();
            setKind(null);
          }}
        />
      </ActivityPanel>
    );
  }

  if (kind === 'Family photos' && familyError) {
    return (
      <ActivityPanel>
        <ActivityText kind="heading">{t('activitiesPlay.familyUnavailableTitle')}</ActivityText>
        <ActivityText>
          {t('activitiesPlay.familyUnavailableBody')}
        </ActivityText>
        <ActivityButton label={t('activitiesPlay.tryAgain')} onPress={() => void startFamily()} disabled={paused} />
        <ActivityButton
          label={t('activitiesPlay.chooseDifferentCards')}
          secondary
          disabled={paused}
          onPress={() => {
            clear();
            setKind(null);
          }}
        />
      </ActivityPanel>
    );
  }

  if (kind === 'Family photos' && familyPeople.length < 2) {
    return (
      <ActivityPanel>
        <ActivityText kind="heading">{t('activitiesPlay.noFamilyReadyTitle')}</ActivityText>
        <ActivityText>
          {t('activitiesPlay.noFamilyReadyBody')}
        </ActivityText>
        <ActivityButton
          label={t('activitiesPlay.chooseDifferentCards')}
          secondary
          disabled={paused}
          onPress={() => {
            clear();
            setKind(null);
          }}
        />
      </ActivityPanel>
    );
  }

  const totalPairs = Math.max(1, tiles.length / 2);
  const matched = tiles.filter((t) => t.matched).length / 2;
  const cols = totalPairs <= 2 ? 2 : 3;
  const size = Math.max(56, Math.min(126, Math.floor((width - 76) / cols)));
  const feedback =
    feedbackState?.kind === 'match'
      ? feedbackState.name
        ? t('activitiesPlay.matchNamedFeedback', { name: feedbackState.name })
        : t('activitiesPlay.matchFeedback')
      : feedbackState?.kind === 'retry'
        ? t('activitiesPlay.tryAnotherPair')
        : '';

  return (
    <ActivityPanel>
      <ActivityText kind="heading" center>
        {t('activitiesPlay.pairsProgress', { matched, total: totalPairs })}
      </ActivityText>
      <ActivityText center>
        {kind === 'Family photos' ? t('activitiesPlay.matchPortraitPrompt') : t('activitiesPlay.turnOverPrompt')}
      </ActivityText>

      <View className="flex-row flex-wrap justify-center gap-3 py-3">
        {tiles.map((tile) => {
          const isOpen = tile.open || tile.matched;
          const symbolName = names[tile.value]
            ? t(`activitiesPlay.symbolNames.${names[tile.value]}` as any, { defaultValue: names[tile.value] })
            : tile.value;
          const cardLabel =
            tile.matched
              ? tile.person
                ? t('activitiesPlay.cardMatchedNamedA11y', { index: tile.id + 1, name: tile.person.name })
                : t('activitiesPlay.cardMatchedA11y', { index: tile.id + 1 })
              : tile.open
                ? tile.faceKind === 'symbol'
                  ? t('activitiesPlay.cardSymbolA11y', { index: tile.id + 1, name: symbolName })
                  : tile.faceKind === 'portrait'
                    ? t('activitiesPlay.cardPhotoA11y', {
                        index: tile.id + 1,
                        name: tile.person?.name ?? t('activitiesPlay.cardMemberFallback'),
                      })
                    : t('activitiesPlay.cardNameA11y', {
                        index: tile.id + 1,
                        name: tile.person?.name ?? '',
                        relation: tile.person?.relationship ?? '',
                      })
                : t('activitiesPlay.cardFaceDownA11y', { index: tile.id + 1 });

          return (
            <Pressable
              key={tile.id}
              accessibilityRole="button"
              accessibilityLabel={cardLabel}
              accessibilityState={{ disabled: paused || tile.matched || tile.open }}
              disabled={paused || tile.matched || tile.open}
              onPress={() => tap(tile.id)}
              style={{
                width: size,
                height: size,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                padding: tile.faceKind === 'name' && isOpen ? 6 : 0,
                backgroundColor: isOpen ? p.soft : p.surface,
                borderWidth: 2,
                borderColor: isOpen ? p.accent : p.border,
              }}
            >
              {!isOpen ? (
                <Text className="font-inter-semibold text-[34px]" style={{ color: p.accent }}>
                  ?
                </Text>
              ) : tile.faceKind === 'symbol' ? (
                <Text className="font-inter-semibold text-[34px]" style={{ color: p.accent }}>
                  {tile.value}
                </Text>
              ) : tile.faceKind === 'portrait' && tile.person ? (
                tile.person.isPrivateMemoryMedia ? (
                  <AuthorizedMemoryImage
                    uri={tile.person.portraitUri}
                    resizeMode="cover"
                    style={{ width: '100%', height: '100%' }}
                    accessibilityLabel={tile.person.name}
                  />
                ) : (
                  <Image
                    source={{ uri: tile.person.portraitUri }}
                    resizeMode="cover"
                    style={{ width: '100%', height: '100%' }}
                  />
                )
              ) : (
                <View className="items-center justify-center gap-0.5 px-1">
                  <Text
                    numberOfLines={2}
                    className="font-inter-semibold text-[15px] leading-[19px] text-center"
                    style={{ color: p.text }}
                  >
                    {tile.person?.name ?? ''}
                  </Text>
                  {!!tile.person?.relationship && (
                    <Text
                      numberOfLines={1}
                      className="font-inter-regular text-[12px] leading-[16px] text-center"
                      style={{ color: p.muted }}
                    >
                      {tile.person.relationship}
                    </Text>
                  )}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <ActivityText center>
        {feedback ||
          (kind === 'Family photos'
            ? t('activitiesPlay.findPortraitHint')
            : t('activitiesPlay.findCardsHint'))}
      </ActivityText>
      <ActivityButton
        label={t('activitiesPlay.restart')}
        secondary
        onPress={() => {
          if (kind === 'Family photos') {
            void startFamily();
          } else {
            startPreset(kind);
          }
        }}
        disabled={paused}
      />
      <ActivityButton
        label={t('activitiesPlay.chooseDifferentCards')}
        secondary
        disabled={paused}
        onPress={() => {
          loadSeq.current += 1;
          clear();
          setKind(null);
        }}
      />
    </ActivityPanel>
  );
}
