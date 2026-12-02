import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { ActivityButton, ActivityPanel, ActivityText, useActivityPalette } from '../components/activities/ActivityUI';
import { AuthorizedMemoryImage } from '../components/memories/AuthorizedMemoryMedia';
import { useAuth } from '../hooks/useAuth';
import {
  loadAuthorizedFamiliarPortraits,
  type FamiliarPersonCard,
} from '../services/activityService';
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
  const p = useActivityPalette();
  const { width } = useWindowDimensions();
  const { user, status } = useAuth();
  const patientId = status === 'authenticated' && user?.id ? user.id : '';

  const [kind, setKind] = useState<ModeKind | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [feedback, setFeedback] = useState('');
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
    setFeedback('');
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
    setFeedback('');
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
        setFeedback(matchedName ? `A match! ${matchedName}` : 'A match!');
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
      setFeedback('Try another pair.');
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
        <ActivityText kind="heading">Choose your cards</ActivityText>
        <ActivityButton
          key="Family photos"
          label="Family photos"
          secondary
          onPress={() => void startFamily()}
          disabled={paused}
        />
        {(Object.keys(sets) as PresetSetName[]).map((k) => (
          <ActivityButton
            key={k}
            label={k}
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
        <ActivityText center>Loading family photos...</ActivityText>
        <ActivityButton
          label="Choose different cards"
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
        <ActivityText kind="heading">Family photos unavailable</ActivityText>
        <ActivityText>
          Unable to load your family photos right now. You can try again or choose another card set.
        </ActivityText>
        <ActivityButton label="Try again" onPress={() => void startFamily()} disabled={paused} />
        <ActivityButton
          label="Choose different cards"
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
        <ActivityText kind="heading">No family photos ready yet</ActivityText>
        <ActivityText>
          Ask your family to add profile photos or tagged photo memories in My People. Meanwhile, you can play Fruit, Animals, or Shapes.
        </ActivityText>
        <ActivityButton
          label="Choose different cards"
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

  return (
    <ActivityPanel>
      <ActivityText kind="heading" center>
        {matched} of {totalPairs} pairs
      </ActivityText>
      <ActivityText center>
        {kind === 'Family photos' ? 'Match each portrait with its name.' : 'Turn over two cards.'}
      </ActivityText>

      <View className="flex-row flex-wrap justify-center gap-3 py-3">
        {tiles.map((t) => {
          const isOpen = t.open || t.matched;
          const cardLabel =
            t.matched
              ? `Card ${t.id + 1}, matched${t.person ? `, ${t.person.name}` : ''}`
              : t.open
                ? t.faceKind === 'symbol'
                  ? `Card ${t.id + 1}, ${names[t.value] ?? t.value}`
                  : t.faceKind === 'portrait'
                    ? `Card ${t.id + 1}, photo of ${t.person?.name ?? 'family member'}`
                    : `Card ${t.id + 1}, ${t.person?.name ?? ''}, ${t.person?.relationship ?? ''}`
                : `Card ${t.id + 1}, face down`;

          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityLabel={cardLabel}
              accessibilityState={{ disabled: paused || t.matched || t.open }}
              disabled={paused || t.matched || t.open}
              onPress={() => tap(t.id)}
              style={({ pressed }) => ({
                width: size,
                height: size,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                padding: t.faceKind === 'name' && isOpen ? 6 : 0,
                backgroundColor: isOpen ? p.soft : p.surface,
                borderWidth: 2,
                borderColor: isOpen ? p.accent : p.border,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              {!isOpen ? (
                <Text className="font-inter-semibold text-[34px]" style={{ color: p.accent }}>
                  ?
                </Text>
              ) : t.faceKind === 'symbol' ? (
                <Text className="font-inter-semibold text-[34px]" style={{ color: p.accent }}>
                  {t.value}
                </Text>
              ) : t.faceKind === 'portrait' && t.person ? (
                t.person.isPrivateMemoryMedia ? (
                  <AuthorizedMemoryImage
                    uri={t.person.portraitUri}
                    resizeMode="cover"
                    style={{ width: '100%', height: '100%' }}
                    accessibilityLabel={t.person.name}
                  />
                ) : (
                  <Image
                    source={{ uri: t.person.portraitUri }}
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
                    {t.person?.name ?? ''}
                  </Text>
                  {!!t.person?.relationship && (
                    <Text
                      numberOfLines={1}
                      className="font-inter-regular text-[12px] leading-[16px] text-center"
                      style={{ color: p.muted }}
                    >
                      {t.person.relationship}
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
            ? 'Find a portrait and its matching name.'
            : 'Find two cards that look alike.')}
      </ActivityText>
      <ActivityButton
        label="Restart"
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
        label="Choose different cards"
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
