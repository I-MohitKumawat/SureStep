
/**
 * SureStep — RoutineStepCard.tsx
 *
 * Shared instruction step editor.
 * Supports instruction text, optional guidance,
 * reference photos and step reordering.
 */

import React, { useState } from 'react';

import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Feather } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';

import type {
  RoutineStepDraft,
} from '../../types/routineForm.types';
import { AuthorizedRoutineImage } from './AuthorizedRoutineImage';
import { useAppTranslation } from '../../i18n';

export interface RoutineStepCardProps {
  step: RoutineStepDraft;

  index: number;
  totalCount: number;

  allowDescription: boolean;
  allowPhotos: boolean;

  onChangeStep: (
    patch: {
      title?: string;
      description?: string;
      photoUri?: string | null;
    },
  ) => void;

  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;

  onPickPhoto?: () => void;
  onRetryPhoto?: () => void;
  onRemovePhoto?: () => void;
}

export const RoutineStepCard: React.FC<
  RoutineStepCardProps
> = ({
  step,
  index,
  totalCount,
  allowDescription,
  allowPhotos,
  onChangeStep,
  onMoveUp,
  onMoveDown,
  onRemove,
  onPickPhoto,
  onRetryPhoto,
  onRemovePhoto,
}) => {

  const theme = useTheme();
  const { t } = useAppTranslation(['routines', 'common']);

  const isDark = theme.mode === 'dark';

  const [titleFocused, setTitleFocused] =
    useState(false);

  const [
    descriptionFocused,
    setDescriptionFocused,
  ] = useState(false);

  const accent = isDark
    ? '#6EE7B7'
    : '#0E7A67';

  const softBackground = isDark
    ? '#16201E'
    : '#F5F8F6';

  const accentBackground = isDark
    ? '#203E32'
    : '#E4F3EC';

  const numberBackground = isDark
    ? '#305244'
    : '#D0EADF';

  const canMoveUp = index > 0;

  const canMoveDown =
    index < totalCount - 1;

  const canPickPhoto =
    allowPhotos && Boolean(onPickPhoto);

  const displayPhotoUri =
    step.localPreviewUri || step.photoUri || null;
  const isUploadingPhoto =
    step.uploadStatus === 'uploading';
  const hasUploadError =
    step.uploadStatus === 'error';
  const uploadProgressPct = Math.max(
    0,
    Math.min(100, step.uploadProgress ?? 0),
  );

  return (
    <View
      className="mb-[12px] rounded-[16px] border p-[12px]"
      style={{
        backgroundColor: softBackground,
        borderColor: theme.colors.borderSubtle,
      }}
    >

      {/* Step header */}

      <View className="mb-[14px] flex-row flex-wrap items-center justify-between gap-[8px]">

        {/* Step identity */}

        <View className="flex-row items-center gap-[9px]">

          <View
            className="min-h-[32px] min-w-[32px] items-center justify-center rounded-[10px] px-[6px]"
            style={{
              backgroundColor:
                numberBackground,
            }}
          >

            <Text
              className="font-inter-semibold text-[14px] leading-[20px]"
              style={{
                color: accent,
              }}
            >
              {index + 1}
            </Text>

          </View>

          <Text
            className="font-inter-semibold text-[14px] leading-[20px]"
            style={{
              color: theme.colors.textPrimary,
            }}
          >
            {t('routines:editor.stepLabel', { number: index + 1 })}
          </Text>

        </View>

        {/* Step actions */}

        <View className="flex-row items-center gap-[4px]">

          {/* Move up */}

          {totalCount > 1 && (

            <Pressable
              disabled={!canMoveUp}
              onPress={onMoveUp}
              accessibilityRole="button"
              accessibilityLabel={t('routines:editor.moveStepUpA11y', { number: index + 1 })}
              accessibilityState={{
                disabled: !canMoveUp,
              }}
              className="h-[44px] w-[44px] items-center justify-center rounded-[10px] active:opacity-70"
              style={{
                opacity: canMoveUp
                  ? 1
                  : 0.35,
              }}
            >

              <Feather
                name="chevron-up"
                size={21}
                color={
                  theme.colors.textSecondary
                }
              />

            </Pressable>

          )}

          {/* Move down */}

          {totalCount > 1 && (

            <Pressable
              disabled={!canMoveDown}
              onPress={onMoveDown}
              accessibilityRole="button"
              accessibilityLabel={t('routines:editor.moveStepDownA11y', { number: index + 1 })}
              accessibilityState={{
                disabled: !canMoveDown,
              }}
              className="h-[44px] w-[44px] items-center justify-center rounded-[10px] active:opacity-70"
              style={{
                opacity: canMoveDown
                  ? 1
                  : 0.35,
              }}
            >

              <Feather
                name="chevron-down"
                size={21}
                color={
                  theme.colors.textSecondary
                }
              />

            </Pressable>

          )}

          {/* Remove step */}

          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={t('routines:editor.removeStepA11y', { number: index + 1 })}
            className="h-[44px] w-[44px] items-center justify-center rounded-[10px] active:opacity-70"
            style={{
              backgroundColor: isDark
                ? '#332222'
                : '#FCECEB',
            }}
          >

            <Feather
              name="trash-2"
              size={18}
              color={
                isDark
                  ? '#FCA5A5'
                  : theme.colors.error
              }
            />

          </Pressable>

        </View>

      </View>

      {/* Required instruction text */}

      <Text
        className="mb-[8px] font-inter-medium text-[13px] leading-[19px]"
        style={{
          color: theme.colors.textPrimary,
        }}
      >
        {t('routines:editor.instructionRequiredLabel')}

        <Text style={{ color: accent }}>
          {' *'}
        </Text>

      </Text>

      <View
        className="rounded-[12px] border px-[12px] py-[10px]"
        style={{
          backgroundColor:
            theme.colors.surface,

          borderColor: titleFocused
            ? accent
            : theme.colors.borderSubtle,
        }}
      >

        <TextInput
          value={step.title}
          onChangeText={(title) =>
            onChangeStep({ title })
          }
          onFocus={() =>
            setTitleFocused(true)
          }
          onBlur={() =>
            setTitleFocused(false)
          }
          placeholder={t('routines:editor.instructionPlaceholder')}
          placeholderTextColor={
            theme.colors.textSecondary
          }
          accessibilityLabel={t('routines:editor.instructionForStepA11y', { number: index + 1 })}
          autoCapitalize="sentences"
          multiline
          className="min-h-[48px] font-inter-medium text-[14px] leading-[21px]"
          style={{
            color:
              theme.colors.textPrimary,

            textAlignVertical: 'top',
          }}
        />

      </View>

      {/* Optional guidance */}

      {allowDescription && (

        <View className="mt-[12px]">

          <Text
            className="mb-[8px] font-inter-medium text-[12px] leading-[18px]"
            style={{
              color:
                theme.colors.textSecondary,
            }}
          >
            {t('routines:editor.additionalGuidanceLabel')}
          </Text>

          <View
            className="rounded-[12px] border px-[12px] py-[10px]"
            style={{
              backgroundColor:
                theme.colors.surface,

              borderColor: descriptionFocused
                ? accent
                : theme.colors.borderSubtle,
            }}
          >

            <TextInput
              value={step.description || ''}
              onChangeText={(description) =>
                onChangeStep({ description })
              }
              onFocus={() =>
                setDescriptionFocused(true)
              }
              onBlur={() =>
                setDescriptionFocused(false)
              }
              placeholder={t('routines:editor.additionalGuidancePlaceholder')}
              placeholderTextColor={
                theme.colors.textSecondary
              }
              accessibilityLabel={t('routines:editor.additionalGuidanceA11y', { number: index + 1 })}
              autoCapitalize="sentences"
              multiline
              className="min-h-[48px] font-inter-regular text-[13px] leading-[20px]"
              style={{
                color:
                  theme.colors.textPrimary,

                textAlignVertical: 'top',
              }}
            />

          </View>

        </View>

      )}

      {/* Reference photo */}

      {displayPhotoUri ? (

        <View className="mt-[14px]">

          <Text
            className="mb-[8px] font-inter-medium text-[13px] leading-[19px]"
            style={{
              color:
                theme.colors.textSecondary,
            }}
          >
            {t('routines:editor.referencePhotoLabel')}
          </Text>

          {/* Existing or selected image */}

          <View
            className="overflow-hidden rounded-[12px] border"
            style={{
              backgroundColor:
                theme.colors.surface,

              borderColor: hasUploadError
                ? theme.colors.error
                : theme.colors.borderSubtle,
            }}
          >

            <View className="relative">
              <AuthorizedRoutineImage
                uri={displayPhotoUri}
                accessibilityLabel={t('routines:editor.referencePhotoA11y', { number: index + 1 })}
                className="w-full"
                style={{
                  aspectRatio: 16 / 10,
                }}
                resizeMode="contain"
              />

              {isUploadingPhoto && (
                <View className="absolute inset-0 items-center justify-center bg-black/45 px-[16px]">
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text className="mt-[8px] font-inter-semibold text-[12px] text-white">
                    {t('routines:editor.uploadingPhotoPct', { pct: uploadProgressPct })}
                  </Text>
                  <View className="mt-[8px] h-[5px] w-full max-w-[200px] overflow-hidden rounded-full bg-white/30">
                    <View
                      className="h-full rounded-full bg-[#6EE7B7]"
                      style={{ width: `${uploadProgressPct}%` }}
                    />
                  </View>
                </View>
              )}
            </View>

            {hasUploadError && (
              <View
                className="flex-row items-center gap-[8px] border-t px-[12px] py-[8px]"
                style={{
                  backgroundColor: isDark ? '#332222' : '#FEF2F2',
                  borderColor: theme.colors.borderSubtle,
                }}
              >
                <Feather
                  name="alert-circle"
                  size={15}
                  color={theme.colors.error}
                />
                <Text
                  className="flex-1 font-inter-regular text-[12px] leading-[17px]"
                  style={{ color: theme.colors.error }}
                >
                  {step.uploadError || t('routines:editor.imageUploadFailed')}
                </Text>
              </View>
            )}

            {/* Photo actions */}

            <View
              className="flex-row flex-wrap items-center border-t px-[4px]"
              style={{
                borderColor:
                  theme.colors.borderSubtle,
              }}
            >

              {hasUploadError && onRetryPhoto && (

                <Pressable
                  onPress={onRetryPhoto}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:editor.retryUploadA11y', { number: index + 1 })}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-[7px] px-[8px] py-[10px] active:opacity-70"
                >

                  <Feather
                    name="rotate-cw"
                    size={15}
                    color={accent}
                  />

                  <Text
                    className="font-inter-semibold text-[12px]"
                    style={{
                      color: accent,
                    }}
                  >
                    {t('common:actions.retry')}
                  </Text>

                </Pressable>

              )}

              {canPickPhoto && !isUploadingPhoto && (

                <Pressable
                  onPress={onPickPhoto}
                  accessibilityRole="button"
                  accessibilityLabel={t('routines:editor.changePhotoA11y', { number: index + 1 })}
                  className="min-h-[44px] flex-1 flex-row items-center justify-center gap-[7px] px-[8px] py-[10px] active:opacity-70"
                >

                  <Feather
                    name="refresh-cw"
                    size={15}
                    color={accent}
                  />

                  <Text
                    className="font-inter-medium text-[12px]"
                    style={{
                      color: accent,
                    }}
                  >
                    {t('routines:editor.changePhoto')}
                  </Text>

                </Pressable>

              )}

              <Pressable
                onPress={() =>
                  onRemovePhoto
                    ? onRemovePhoto()
                    : onChangeStep({
                        photoUri: null,
                      })
                }
                accessibilityRole="button"
                accessibilityLabel={t('routines:editor.removePhotoA11y', { number: index + 1 })}
                className="min-h-[44px] flex-1 flex-row items-center justify-center gap-[7px] px-[8px] py-[10px] active:opacity-70"
              >

                <Feather
                  name="trash-2"
                  size={15}
                  color={theme.colors.error}
                />

                <Text
                  className="font-inter-medium text-[12px]"
                  style={{
                    color: theme.colors.error,
                  }}
                >
                  {isUploadingPhoto ? t('common:actions.cancel') : t('common:actions.remove')}
                </Text>

              </Pressable>

            </View>

          </View>

        </View>

      ) : canPickPhoto ? (

        /* Optional photo attachment */

        <Pressable
          onPress={onPickPhoto}
          accessibilityRole="button"
          accessibilityLabel={t('routines:editor.addPhotoA11y', { number: index + 1 })}
          className="mt-[14px] min-h-[68px] flex-row items-center gap-[10px] rounded-[12px] border border-dashed p-[12px] active:opacity-75"
          style={{
            backgroundColor:
              theme.colors.surface,

            borderColor: isDark
              ? '#3B5C4D'
              : '#B7D5C8',
          }}
        >

          <View
            className="h-[40px] w-[40px] items-center justify-center rounded-[10px]"
            style={{
              backgroundColor:
                accentBackground,
            }}
          >

            <Feather
              name="image"
              size={22}
              color={accent}
            />

          </View>

          <View className="flex-1">

            <Text
              className="font-inter-medium text-[13px] leading-[19px]"
              style={{
                color: accent,
              }}
            >
              {t('routines:editor.addReferencePhoto')}
            </Text>

            <Text
              className="mt-[2px] font-inter-regular text-[11px] leading-[17px]"
              style={{
                color:
                  theme.colors.textSecondary,
              }}
            >
              {t('routines:editor.optional')}
            </Text>

          </View>

          <Feather
            name="plus"
            size={19}
            color={accent}
          />

        </Pressable>

      ) : null}

    </View>
  );
};
