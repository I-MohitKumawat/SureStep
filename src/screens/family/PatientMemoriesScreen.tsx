import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { Video, ResizeMode } from 'expo-av';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useFamilyContext } from '../../context/FamilyContext';
import {
  createPatientMemory,
  deleteOrphanedMemoryMedia,
  deletePatientMemory,
  updatePatientMemory,
  uploadPatientMemoryMedia,
  type MemoryItem,
  type UploadedMemoryMedia,
} from '../../services/memoryService';
import { fetchConnectedPeople, type ConnectedPerson } from '../../services/relationshipService';
import { getSocket } from '../../services/socketClient';
import { Action, Back, MemoryGrid, MemoryState, remoteMedia, useMemoryColors, useMemoryPage } from '../../components/memories/MemoryUI';
import { AuthorizedMemoryImage, AuthorizedMemoryVideo } from '../../components/memories/AuthorizedMemoryMedia';
import { KeyboardAwareModalContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<FamilyStackParams, 'PatientMemoriesScreen'>;
type Kind = MemoryItem['media_type'];
type UploadStatus = 'idle' | 'uploading' | 'uploaded' | 'error';

const types: { key: Kind; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'PHOTO', icon: 'image-outline' },
  { key: 'VIDEO', icon: 'videocam-outline' },
  { key: 'TEXT', icon: 'chatbubble-ellipses-outline' },
];

const filters = [
  { key: 'ALL' },
  { key: 'PHOTO' },
  { key: 'VIDEO' },
  { key: 'TEXT' },
] as const;

export const PatientMemoriesScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useAppTranslation('family');
  const { patientId } = route.params;
  const focused = useIsFocused();
  const { isOwner, hasPermission, patients, isLoading } = useFamilyContext();
  const colors = useMemoryColors(true);
  const patient = patients.find((p) => p.id === patientId);
  const patientName = patient?.name || route.params.patientName || t('memoriesScreen.patientFallback');
  const inScope = Boolean(patient);
  const composerScrollProps = useKeyboardScrollIntoView();
  const canManageMemories = !isLoading && inScope && (isOwner || hasPermission('Manage Patient Memories'));
  const page = useMemoryPage(patientId, undefined, 24, inScope && !isLoading && focused);

  const [filter, setFilter] = useState<'ALL' | Kind>('ALL');
  const [open, setOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [associatedPersonId, setAssociatedPersonId] = useState<string | null>(null);
  const [people, setPeople] = useState<ConnectedPerson[]>([]);
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>('idle');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMemoryMedia | null>(null);
  const [existingMediaKey, setExistingMediaKey] = useState<string | null>(null);
  const [existingMediaAssetId, setExistingMediaAssetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');

  const mutationLock = useRef(false);
  const pickerSequence = useRef(0);
  const uploadSeq = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const uploadedDraftRef = useRef<{ patientId: string; mediaId: string } | null>(null);
  const scopeRef = useRef({ patientId, canManageMemories });
  scopeRef.current = { patientId, canManageMemories };
  const [draftPatient, setDraftPatient] = useState('');

  const cleanupOrphanDraft = (candidate?: { patientId: string; mediaId: string } | null) => {
    const target = candidate ?? uploadedDraftRef.current;
    if (target?.mediaId && target?.patientId) {
      if (target === uploadedDraftRef.current) uploadedDraftRef.current = null;
      void deleteOrphanedMemoryMedia(target.patientId, target.mediaId).catch(() => undefined);
    }
  };

  const reset = (cleanupDraft = true) => {
    pickerSequence.current++;
    uploadSeq.current++;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (cleanupDraft) cleanupOrphanDraft();
    uploadedDraftRef.current = null;
    setEditingMemory(null);
    setKind(null);
    setTitle('');
    setCaption('');
    setAssociatedPersonId(null);
    setAsset(null);
    setUploadStatus('idle');
    setUploadProgress(0);
    setUploadedMedia(null);
    setExistingMediaKey(null);
    setExistingMediaAssetId(null);
    setError('');
    setPicking(false);
  };

  useEffect(() => {
    if (!canManageMemories || draftPatient !== patientId) {
      setOpen(false);
      reset(true);
    }
  }, [canManageMemories, patientId, draftPatient]);

  useEffect(() => {
    let active = true;
    if (!inScope || isLoading) {
      setPeople([]);
      return;
    }
    void fetchConnectedPeople({ patientId, throwOnError: false }).then((list) => {
      if (active) setPeople(list);
    });
    return () => {
      active = false;
    };
  }, [patientId, inScope, isLoading]);

  // Reload cleanly on realtime events & close composer immediately if permissions are revoked
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !patientId) return;
    socket.emit('join:patient', patientId);

    const onMemoryChanged = (payload: any) => {
      const targetId = payload?.patientId ?? payload?.patient_id;
      if (targetId && targetId !== patientId) return;
      void page.reload();
    };

    socket.on('memory:created', onMemoryChanged);
    socket.on('memory:updated', onMemoryChanged);
    socket.on('memory:deleted', onMemoryChanged);

    return () => {
      socket.off('memory:created', onMemoryChanged);
      socket.off('memory:updated', onMemoryChanged);
      socket.off('memory:deleted', onMemoryChanged);
    };
  }, [patientId, page.reload]);

  const startMediaUpload = async (
    selectedAsset: ImagePicker.ImagePickerAsset,
    mediaKind: 'PHOTO' | 'VIDEO',
  ) => {
    const seqId = ++uploadSeq.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    cleanupOrphanDraft();
    setUploadedMedia(null);
    setUploadStatus('uploading');
    setUploadProgress(0);
    setError('');

    try {
      const stored = await uploadPatientMemoryMedia(
        patientId,
        {
          uri: selectedAsset.uri,
          mediaType: mediaKind,
          fileName: selectedAsset.fileName,
          mimeType: selectedAsset.mimeType,
          fileSize: selectedAsset.fileSize,
        },
        (pct) => {
          if (seqId === uploadSeq.current) setUploadProgress(pct);
        },
        controller.signal,
      );

      if (seqId !== uploadSeq.current || scopeRef.current.patientId !== patientId) {
        cleanupOrphanDraft({ patientId, mediaId: stored.mediaId });
        return;
      }

      uploadedDraftRef.current = { patientId, mediaId: stored.mediaId };
      setUploadedMedia(stored);
      setUploadStatus('uploaded');
      setUploadProgress(100);
    } catch (err: any) {
      if (controller.signal.aborted || seqId !== uploadSeq.current) return;
      const msg = translateApiError(
        err,
        t,
        mediaKind === 'PHOTO' ? 'family:memoriesScreen.uploadPhotoFailed' : 'family:memoriesScreen.uploadVideoFailed',
      );
      setUploadStatus('error');
      setError(msg);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const begin = () => {
    if (!canManageMemories) return;
    reset(true);
    setDraftPatient(patientId);
    setOpen(true);
  };

  const beginEdit = (memory: MemoryItem) => {
    if (!canManageMemories || memory.patient_id !== patientId) return;
    reset(true);
    setDraftPatient(patientId);
    setEditingMemory(memory);
    setKind(memory.media_type);
    setTitle(memory.title);
    setCaption(memory.caption || '');
    setAssociatedPersonId(memory.associated_person_id || null);
    setExistingMediaKey(memory.media_key || null);
    setExistingMediaAssetId(memory.media_asset_id || null);
    setOpen(true);
  };

  const close = () => {
    if (busy) return;
    setOpen(false);
    reset(true);
  };

  const chooseType = (value: Kind) => {
    pickerSequence.current++;
    uploadSeq.current++;
    abortControllerRef.current?.abort();
    cleanupOrphanDraft();
    setKind(value);
    setAsset(null);
    setUploadedMedia(null);
    setUploadStatus('idle');
    setUploadProgress(0);
    setExistingMediaKey(null);
    setExistingMediaAssetId(null);
    setError('');
    setPicking(false);
  };

  const pickMedia = async () => {
    if (!canManageMemories || !kind || kind === 'TEXT' || picking || busy) return;
    const id = ++pickerSequence.current;
    setPicking(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: kind === 'PHOTO' ? ['images'] : ['videos'],
        allowsEditing: false,
        quality: 0.85,
      });
      if (id !== pickerSequence.current) return;
      if (!result.canceled && result.assets.length) {
        const chosen = result.assets[0];
        setAsset(chosen);
        void startMediaUpload(chosen, kind);
      }
    } catch {
      if (id === pickerSequence.current) setError(t('memoriesScreen.mediaLibraryError'));
    } finally {
      if (id === pickerSequence.current) setPicking(false);
    }
  };

  const removePickedMedia = () => {
    uploadSeq.current++;
    abortControllerRef.current?.abort();
    cleanupOrphanDraft();
    setAsset(null);
    setUploadedMedia(null);
    setUploadStatus('idle');
    setUploadProgress(0);
    setExistingMediaKey(null);
    setExistingMediaAssetId(null);
    setError('');
  };

  const hasValidMediaForPublish =
    kind === 'TEXT' ||
    Boolean(uploadedMedia?.mediaId && uploadedMedia?.mediaKey && uploadStatus === 'uploaded') ||
    Boolean(editingMemory && existingMediaKey && uploadStatus === 'idle' && kind === editingMemory.media_type);

  const canPublish =
    canManageMemories &&
    draftPatient === patientId &&
    Boolean(kind) &&
    Boolean(title.trim()) &&
    hasValidMediaForPublish &&
    uploadStatus !== 'uploading' &&
    !busy;

  const publish = async () => {
    if (!canPublish || mutationLock.current) return;
    if (!scopeRef.current.canManageMemories || scopeRef.current.patientId !== patientId) {
      setError(t('memoriesScreen.manageDeniedError'));
      return;
    }

    mutationLock.current = true;
    setBusy(true);
    setError('');
    try {
      if (editingMemory) {
        const updated = await updatePatientMemory(patientId, editingMemory.id, {
          title: title.trim(),
          media_type: kind!,
          caption: caption.trim() ? caption.trim() : null,
          associated_person_id: associatedPersonId,
          ...(kind === 'TEXT'
            ? { media_key: null, media_asset_id: null }
            : uploadedMedia
              ? { media_key: uploadedMedia.mediaKey, media_asset_id: uploadedMedia.mediaId }
              : {}),
        });
        if (scopeRef.current.patientId === patientId) {
          uploadedDraftRef.current = null;
          setOpen(false);
          reset(false);
          page.updateLocal(updated);
          await page.reload();
        }
      } else {
        await createPatientMemory(patientId, {
          title: title.trim(),
          media_type: kind!,
          caption: caption.trim() || undefined,
          associated_person_id: associatedPersonId || undefined,
          ...(kind !== 'TEXT' && uploadedMedia
            ? { media_key: uploadedMedia.mediaKey, media_asset_id: uploadedMedia.mediaId }
            : {}),
        });
        if (scopeRef.current.patientId === patientId) {
          uploadedDraftRef.current = null;
          setOpen(false);
          reset(false);
          setFilter('ALL');
          await page.reload();
        }
      }
    } catch (err: any) {
      const msg = translateApiError(err, t, 'family:memoriesScreen.shareFailedFallback');
      setError(msg);
    } finally {
      mutationLock.current = false;
      setBusy(false);
    }
  };

  const remove = (m: MemoryItem) => {
    if (!canManageMemories || m.patient_id !== patientId) return;
    Alert.alert(
      t('memoriesScreen.removeConfirmTitle'),
      t('memoriesScreen.removeConfirmBody', { title: m.title, name: patientName }),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('common:actions.remove'),
          style: 'destructive',
          onPress: async () => {
            if (
              mutationLock.current ||
              scopeRef.current.patientId !== patientId ||
              !scopeRef.current.canManageMemories
            ) {
              return;
            }
            mutationLock.current = true;
            try {
              await deletePatientMemory(patientId, m.id);
              if (scopeRef.current.patientId === patientId) {
                page.removeLocal(m.id);
                await page.reload();
              }
            } catch {
              Alert.alert(t('memoriesScreen.removeFailedTitle'), t('common:actions.tryAgain'));
            } finally {
              mutationLock.current = false;
            }
          },
        },
      ],
    );
  };

  const items = page.items.filter(
    (m) => m.patient_id === patientId && (filter === 'ALL' || m.media_type === filter),
  );
  const inputStyle = { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text };
  const resolvedExisting = remoteMedia(existingMediaKey);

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
          <Back colors={colors} onPress={() => navigation.goBack()} />
          <Text className="font-inter-semibold text-[27px] leading-[35px]" style={{ color: colors.text }}>
            {t('memoriesScreen.title')}
          </Text>
          <View className="rounded-[16px] flex-row items-center gap-3 p-4" style={{ backgroundColor: colors.soft }}>
            <Ionicons name="person-circle-outline" size={32} color={colors.accent} />
            <View className="flex-1">
              <Text className="font-inter-regular text-[12px]" style={{ color: colors.muted }}>{t('memoriesScreen.sharingWith')}</Text>
              <Text className="font-inter-semibold text-[17px]" style={{ color: colors.text }}>{patientName}</Text>
            </View>
          </View>
          {canManageMemories && (
            <View className="rounded-[20px] border p-4 gap-3" style={{ backgroundColor: colors.surface, borderColor: colors.border }}>
              <Text className="font-inter-semibold text-[18px]" style={{ color: colors.text }}>{t('memoriesScreen.shareCardTitle')}</Text>
              <Text className="font-inter-regular text-[14px] leading-[21px]" style={{ color: colors.muted }}>
                {t('memoriesScreen.shareCardBody')}
              </Text>
              <Action colors={colors} primary icon="add-circle-outline" label={t('memoriesScreen.shareMemoryBtn')} onPress={begin} />
            </View>
          )}
          {isLoading ? (
            <MemoryState colors={colors} loading empty="" />
          ) : !inScope ? (
            <MemoryState colors={colors} empty={t('memoriesScreen.notInScope')} />
          ) : (
            <>
              <View className="flex-row flex-wrap gap-2">
                {filters.map((f) => (
                  <Pressable
                    key={f.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: filter === f.key }}
                    onPress={() => setFilter(f.key)}
                    className="min-h-[44px] items-center justify-center rounded-[12px] border px-4 py-2"
                    style={{
                      backgroundColor: filter === f.key ? colors.soft : colors.surface,
                      borderColor: filter === f.key ? colors.accent : colors.border,
                    }}
                  >
                    <Text className="font-inter-medium text-[14px]" style={{ color: filter === f.key ? colors.accent : colors.muted }}>
                      {(t as any)(`memoriesScreen.filters.${f.key}`)}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {page.error && page.items.length > 0 && <MemoryState colors={colors} error empty="" retry={() => void page.reload()} />}
              {!items.length ? (
                <MemoryState
                  colors={colors}
                  loading={page.loading}
                  error={page.error}
                  empty={filter === 'ALL' ? t('memoriesScreen.emptyAll') : t('memoriesScreen.emptyFiltered')}
                  retry={() => void page.reload()}
                />
              ) : (
                <MemoryGrid
                  colors={colors}
                  items={items}
                  onOpen={(m, i) => navigation.navigate('PatientMemoryViewerScreen', { memory: m, memories: items, initialIndex: i })}
                  onEdit={canManageMemories ? beginEdit : undefined}
                  onRemove={canManageMemories ? remove : undefined}
                />
              )}
              {page.hasMore && (
                <Action
                  colors={colors}
                  label={page.moreLoading ? t('common:loading') : t('memoriesScreen.loadMore')}
                  disabled={page.moreLoading || page.refreshing || page.loading}
                  onPress={page.loadMore}
                />
              )}
            </>
          )}
        </View>
      </ScrollView>

      <Modal visible={open && canManageMemories && draftPatient === patientId} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
        <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.bg }}>
          <KeyboardAwareModalContainer>
          <ScrollView ref={composerScrollProps.scrollRef} onScroll={composerScrollProps.onScroll} scrollEventThrottle={composerScrollProps.scrollEventThrottle} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
            <View className="w-full max-w-[640px] self-center gap-4">
              <View className="flex-row items-center gap-3">
                <View className="flex-1">
                  <Text className="font-inter-semibold text-[24px]" style={{ color: colors.text }}>
                    {editingMemory ? t('memoriesScreen.editTitle') : t('memoriesScreen.createTitle')}
                  </Text>
                  <Text className="font-inter-regular text-[14px]" style={{ color: colors.muted }}>
                    {t('memoriesScreen.forPatient', { name: patientName })}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('memoriesScreen.closeComposerA11y')}
                  disabled={busy}
                  onPress={close}
                  className="h-[44px] w-[44px] rounded-[12px] items-center justify-center"
                  style={{ backgroundColor: colors.soft }}
                >
                  <Ionicons name="close" size={24} color={colors.accent} />
                </Pressable>
              </View>

              <View className="flex-row gap-2">
                {types.map((tp) => (
                  <Pressable
                    key={tp.key}
                    onPress={() => chooseType(tp.key)}
                    disabled={busy || uploadStatus === 'uploading'}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: kind === tp.key, disabled: busy || uploadStatus === 'uploading' }}
                    className="flex-1 min-h-[72px] rounded-[14px] border items-center justify-center gap-2 p-2"
                    style={{
                      backgroundColor: kind === tp.key ? colors.soft : colors.surface,
                      borderColor: kind === tp.key ? colors.accent : colors.border,
                    }}
                  >
                    <Ionicons name={tp.icon} size={25} color={kind === tp.key ? colors.accent : colors.muted} />
                    <Text className="font-inter-medium text-[14px]" style={{ color: colors.text }}>{(t as any)(`memoriesScreen.types.${tp.key}`)}</Text>
                  </Pressable>
                ))}
              </View>

              {kind && (
                <>
                  {kind !== 'TEXT' && (
                    <View className="rounded-[18px] border p-3 gap-3" style={{ borderColor: colors.border, backgroundColor: colors.surface }}>
                      {asset ? (
                        kind === 'PHOTO' ? (
                          <Image source={{ uri: asset.uri }} style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12 }} resizeMode="contain" />
                        ) : (
                          <Video
                            key={asset.uri}
                            source={{ uri: asset.uri }}
                            useNativeControls
                            shouldPlay={false}
                            isLooping={false}
                            resizeMode={ResizeMode.CONTAIN}
                            style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12, backgroundColor: '#000000' }}
                            onError={() => setError(t('memoriesScreen.videoPreviewError'))}
                          />
                        )
                      ) : resolvedExisting ? (
                        kind === 'PHOTO' ? (
                          <AuthorizedMemoryImage
                            uri={existingMediaKey}
                            accentColor={colors.accent}
                            style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12 }}
                            resizeMode="contain"
                          />
                        ) : (
                          <AuthorizedMemoryVideo
                            uri={existingMediaKey}
                            accentColor={colors.accent}
                            style={{ width: '100%', aspectRatio: 1.5, borderRadius: 12, backgroundColor: '#000000' }}
                          />
                        )
                      ) : null}

                      {uploadStatus === 'uploading' && (
                        <View className="flex-row items-center gap-2 px-1">
                          <ActivityIndicator size="small" color={colors.accent} />
                          <Text className="flex-1 font-inter-medium text-[13px]" style={{ color: colors.accent }}>
                            {kind === 'PHOTO'
                              ? t('memoriesScreen.uploadingPhoto', { pct: uploadProgress })
                              : t('memoriesScreen.uploadingVideo', { pct: uploadProgress })}
                          </Text>
                        </View>
                      )}
                      {uploadStatus === 'uploaded' && uploadedMedia && (
                        <Text className="font-inter-medium text-[13px] px-1" style={{ color: colors.accent }}>
                          {kind === 'PHOTO' ? t('memoriesScreen.photoReady') : t('memoriesScreen.videoReady')}
                        </Text>
                      )}

                      <Action
                        colors={colors}
                        label={
                          picking
                            ? t('memoriesScreen.opening')
                            : asset || resolvedExisting
                              ? kind === 'PHOTO'
                                ? t('memoriesScreen.changePhoto')
                                : t('memoriesScreen.changeVideo')
                              : kind === 'PHOTO'
                                ? t('memoriesScreen.choosePhoto')
                                : t('memoriesScreen.chooseVideo')
                        }
                        icon={kind === 'PHOTO' ? 'image-outline' : 'videocam-outline'}
                        disabled={picking || busy || uploadStatus === 'uploading'}
                        onPress={() => void pickMedia()}
                      />
                      {uploadStatus === 'error' && asset && (
                        <Action
                          colors={colors}
                          label={t('memoriesScreen.retryUpload')}
                          icon="refresh"
                          disabled={busy}
                          onPress={() => void startMediaUpload(asset, kind)}
                        />
                      )}
                      {(asset || uploadStatus === 'uploading') && (
                        <Action
                          colors={colors}
                          label={uploadStatus === 'uploading' ? t('memoriesScreen.cancelUpload') : t('memoriesScreen.removeFile')}
                          onPress={removePickedMedia}
                        />
                      )}
                      {kind === 'VIDEO' && (
                        <Text className="font-inter-regular text-[12px] leading-[18px]" style={{ color: colors.muted }}>
                          {t('memoriesScreen.videoHint')}
                        </Text>
                      )}
                    </View>
                  )}

                  <Text className="font-inter-medium text-[14px]" style={{ color: colors.text }}>{t('memoriesScreen.titleLabel')}</Text>
                  <TextInput
                    accessibilityLabel={t('memoriesScreen.titleA11y')}
                    value={title}
                    onChangeText={setTitle}
                    editable={!busy}
                    placeholder={t('memoriesScreen.titlePlaceholder')}
                    placeholderTextColor={colors.muted}
                    className="rounded-[12px] border min-h-[52px] px-3 py-3 font-inter-medium text-[15px]"
                    style={inputStyle}
                  />

                  <Text className="font-inter-medium text-[14px]" style={{ color: colors.text }}>{t('memoriesScreen.messageLabel')}</Text>
                  <TextInput
                    accessibilityLabel={t('memoriesScreen.messageA11y')}
                    value={caption}
                    onChangeText={setCaption}
                    editable={!busy}
                    placeholder={t('memoriesScreen.messagePlaceholder')}
                    placeholderTextColor={colors.muted}
                    multiline
                    className="rounded-[12px] border min-h-[110px] p-3 font-inter-regular text-[15px] leading-[22px]"
                    style={{ ...inputStyle, textAlignVertical: 'top' }}
                  />

                  {people.length > 0 && (
                    <View className="gap-2">
                      <Text className="font-inter-medium text-[14px]" style={{ color: colors.text }}>
                        {t('memoriesScreen.tagPersonLabel')}
                      </Text>
                      <View className="flex-row flex-wrap gap-2">
                        {people.map((person) => {
                          const selected = associatedPersonId === person.id;
                          return (
                            <Pressable
                              key={person.id}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: selected }}
                              disabled={busy}
                              onPress={() => setAssociatedPersonId(selected ? null : person.id)}
                              className="min-h-[44px] rounded-[12px] border px-3 py-2 justify-center"
                              style={{
                                backgroundColor: selected ? colors.soft : colors.surface,
                                borderColor: selected ? colors.accent : colors.border,
                              }}
                            >
                              <Text className="font-inter-medium text-[13px]" style={{ color: selected ? colors.accent : colors.text }}>
                                {person.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  <Text className="font-inter-regular text-[13px] leading-[19px]" style={{ color: colors.muted }}>
                    {t('memoriesScreen.privacyNote')}
                  </Text>
                  {!!error && (
                    <Text accessibilityLiveRegion="polite" className="font-inter-medium text-[14px]" style={{ color: colors.danger }}>
                      {error}
                    </Text>
                  )}
                  <Action
                    colors={colors}
                    label={busy ? t('common:actions.saving') : editingMemory ? t('common:actions.saveChanges') : t('memoriesScreen.shareMemoryBtn')}
                    icon={editingMemory ? 'checkmark-outline' : 'send-outline'}
                    primary
                    disabled={!canPublish}
                    onPress={() => void publish()}
                  />
                </>
              )}
            </View>
          </ScrollView>
          </KeyboardAwareModalContainer>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};
