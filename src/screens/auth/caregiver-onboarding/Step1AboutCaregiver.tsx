import {useRolePalette} from '../../../theme/rolePalette';

/**
 * SureStep — src/screens/auth/caregiver-onboarding/Step1AboutCaregiver.tsx
 * Caregiver Onboarding Step 1: Personal details.
 */

import React, { useState } from 'react';

import {
  Alert,
  Image,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';

import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';

import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

import { OnboardingLayout } from '../../../components/onboarding/OnboardingLayout';

import {
  SUPPORTED_LANGUAGES,
  resolveLanguageCode,
} from '../../../constants/languages';
import { formatLocalizedDate, useAppTranslation } from '../../../i18n';

interface Step1Props {
  name: string;
  dob: string;
  gender: string;
  language: string;
  city: string;
  photoUri?: string;

  onUpdate: (fields: {
    name?: string;
    dob?: string;
    gender?: string;
    language?: string;
    city?: string;
    photoUri?: string;
  }) => void;

  onNext: () => void;
  onBack: () => void;
}

const GENDER_OPTIONS = [
  'Female',
  'Male',
  'Non-binary',
  'Prefer not to say',
];

const formatLocalDate = (date: Date): string => {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1
  ).padStart(2, '0');

  const day = String(
    date.getDate()
  ).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const calculateAge = (
  dobString: string
): number | null => {
  if (!dobString) return null;

  const birthDate = new Date(
    `${dobString}T12:00:00`
  );

  if (isNaN(birthDate.getTime())) {
    return null;
  }

  const today = new Date();

  let age =
    today.getFullYear() -
    birthDate.getFullYear();

  const monthDifference =
    today.getMonth() -
    birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (
      monthDifference === 0 &&
      today.getDate() < birthDate.getDate()
    )
  ) {
    age--;
  }

  return age;
};

export const Step1AboutCaregiver: React.FC<
  Step1Props
> = ({
  name,
  dob,
  gender,
  language,
  city,
  photoUri,
  onUpdate,
  onNext,
  onBack,
}) => {
  const { t, i18n } = useAppTranslation('onboarding');
  const stepPalette=useRolePalette('CAREGIVER');


  const [showDatePicker, setShowDatePicker] =
    useState(false);

  const [showLanguages, setShowLanguages] =
    useState(false);

  const [focusedField, setFocusedField] =
    useState<'name' | 'city' | null>(null);

  const [dateValue, setDateValue] =
    useState<Date>(
      dob
        ? new Date(`${dob}T12:00:00`)
        : new Date(1990, 0, 1)
    );

  /* Minimum caregiver age: 18 */

  const maximumDate = new Date();

  maximumDate.setFullYear(
    maximumDate.getFullYear() - 18
  );

  // Handle leap-year rollover conservatively.
  if (maximumDate.getMonth() !== new Date().getMonth()) {
    maximumDate.setDate(0);
  }

  const minimumDate = new Date(1940, 0, 1);

  const age = calculateAge(dob);

  const selectedLanguage =
    SUPPORTED_LANGUAGES.find(
      (item) =>
        Boolean(language) &&
        resolveLanguageCode(language) === item.code
    );

  const isComplete =
    name.trim().length > 0 &&
    dob.length > 0 &&
    age !== null &&
    age >= 18 &&
    dob >= formatLocalDate(minimumDate) &&
    dob <= formatLocalDate(maximumDate) &&
    GENDER_OPTIONS.includes(gender) &&
    Boolean(selectedLanguage) &&
    city.trim().length > 0;

  const formattedDate = dob
    ? formatLocalizedDate(
        new Date(`${dob}T12:00:00`),
        i18n.language,
        {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        },
      )
    : '';

  /* Date selection */

  const handleDateChange = (
    event: DateTimePickerEvent,
    selected?: Date
  ) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }

    if (event.type === 'set' && selected) {
      setDateValue(selected);

      onUpdate({
        dob: formatLocalDate(selected),
      });
    }
  };

  /* Profile photo */

  const pickPhoto = async () => {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          t('shared.permissionNeeded'),
          t('shared.photoPermissionBody')
        );

        return;
      }

      const result =
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes:
            ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.7,
        });

      if (
        !result.canceled &&
        result.assets[0]?.uri
      ) {
        onUpdate({
          photoUri: result.assets[0].uri,
        });
      }
    } catch {
      Alert.alert(
        t('shared.photoSelectError'),
        t('shared.tryAgain')
      );
    }
  };

  return (
    <OnboardingLayout
      title={t('caregiverSteps.step1.title')}
      subtitle={t('caregiverSteps.step1.subtitle')}
      currentStep={1}
      totalSteps={9}
      iconName="person-outline"
      backgroundVariant="ocean"
      layoutVariant="minimal"
      onBack={onBack}
      onNext={onNext}
      isNextDisabled={!isComplete}
    >

      {/* Main white container */}

      <View
        className="rounded-[20px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422] p-[16px]"
        style={{
          shadowColor: '#254D51',
          shadowOpacity: 0.08,
          shadowOffset: {
            width: 0,
            height: 3,
          },
          shadowRadius: 8,
          elevation: 2,
        }}
      >

        {/* Profile photo */}

        <Pressable
          onPress={pickPhoto}
          accessibilityRole="button"
          accessibilityLabel={
            photoUri
              ? t('caregiverSteps.step1.changePhotoA11y')
              : t('caregiverSteps.step1.addPhotoA11y')
          }
          className="mb-[16px] flex-row items-center gap-[12px] active:opacity-70"
        >

          <View className="relative h-[56px] w-[56px]">

            {photoUri ? (
              <Image
                source={{ uri: photoUri }}
                className="h-[56px] w-[56px] rounded-full"
              />
            ) : (
              <View className="h-[56px] w-[56px] items-center justify-center rounded-full bg-[#D2F1F1] dark:bg-[#203D43]">
                <Ionicons
                  name="camera-outline"
                  size={24}
                  color={stepPalette.dark?stepPalette.accent:'#256C78'}
                />
              </View>
            )}

            <View className="absolute bottom-0 right-0 h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-white dark:border-[#384B43] bg-brand">
              <Ionicons
                name="pencil"
                size={10}
                color="#FFFFFF"
              />
            </View>

          </View>

          <View className="flex-1">
            <Text className="font-inter-semibold text-[14px] text-care-ink dark:text-[#F5F7F6]">
              {photoUri
                ? t('caregiverSteps.step1.changePhotoA11y')
                : t('caregiverSteps.step1.addPhoto')}
            </Text>

            <Text className="mt-[3px] font-inter-regular text-[12px] text-care-muted dark:text-[#B5C4BD]">
              {t('shared.optional')}
            </Text>
          </View>

          <Ionicons
            name="chevron-forward"
            size={17}
            color={stepPalette.muted}
          />

        </Pressable>

        <View className="mb-[16px] h-px bg-care-border dark:bg-[#30453B]" />

        {/* Full legal name */}

        <Text className="mb-[6px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          {t('caregiverSteps.step1.fullName')}
        </Text>

        <View
          className={`mb-[16px] min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] ${
            focusedField === 'name'
              ? 'border-brand dark:border-[#6EE7B7]'
              : 'border-care-border dark:border-[#384B43]'
          }`}
        >
          <Ionicons
            name="person-outline"
            size={18}
            color={
              focusedField === 'name'
                ? '#0E7A67'
                : '#256C78'
            }
          />

          <TextInput
            className="min-h-[48px] flex-1 font-inter-regular text-[14px] text-care-ink dark:text-[#F5F7F6]"
            accessibilityLabel={t('caregiverSteps.step1.fullName')}
            placeholder={t('caregiverSteps.step1.namePlaceholder')}
            placeholderTextColor={stepPalette.muted}
            value={name}
            onChangeText={(text) =>
              onUpdate({ name: text })
            }
            onFocus={() =>
              setFocusedField('name')
            }
            onBlur={() =>
              setFocusedField(null)
            }
            autoCapitalize="words"
            autoComplete="name"
            autoCorrect={false}
          />
        </View>

        {/* Date of birth */}

        <View className="mb-[6px] flex-row items-center justify-between gap-[8px]">

          <Text className="font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
            {t('caregiverSteps.step1.dobLabel')}
          </Text>

          {age !== null && age >= 0 && (
            <Text className="font-inter-medium text-[12px] text-brand-dark dark:text-[#9CE2D0]">
              {t('caregiverSteps.step1.ageYears', { age })}
            </Text>
          )}

        </View>

        <Pressable
          onPress={() => {
            setShowLanguages(false);
            setShowDatePicker(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${t('caregiverSteps.step1.dobLabel')}, ${
            formattedDate || t('shared.notSelected')
          }`}
          className="min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816] px-[12px] active:opacity-70"
        >
          <Ionicons
            name="calendar-outline"
            size={18}
            color={stepPalette.dark?stepPalette.accent:'#256C78'}
          />

          <Text
            className={`flex-1 font-inter-regular text-[14px] ${
              dob
                ? 'text-care-ink dark:text-[#F5F7F6]'
                : 'text-care-muted dark:text-[#B5C4BD]'
            }`}
          >
            {formattedDate ||
              t('caregiverSteps.step1.selectDob')}
          </Text>

          <Ionicons
            name="chevron-down"
            size={16}
            color={stepPalette.muted}
          />
        </Pressable>

        {showDatePicker && (
          <View>

            <DateTimePicker
              value={
                dateValue > maximumDate
                  ? maximumDate
                  : dateValue < minimumDate
                    ? minimumDate
                    : dateValue
              }
              mode="date"
              display={
                Platform.OS === 'ios'
                  ? 'spinner'
                  : 'default'
              }
              themeVariant={stepPalette.dark ? 'dark' : 'light'}
              maximumDate={maximumDate}
              minimumDate={minimumDate}
              onChange={handleDateChange}
            />

            {Platform.OS === 'ios' && (
              <Pressable
                onPress={() =>
                  setShowDatePicker(false)
                }
                accessibilityRole="button"
                className="min-h-[44px] items-end justify-center"
              >
                <Text className="font-inter-semibold text-brand dark:text-[#9CE2D0]">
                  {t('shared.done')}
                </Text>
              </Pressable>
            )}

          </View>
        )}

        {age !== null && age < 18 && (
          <Text className="mt-[6px] font-inter-regular text-[12px] text-red-600 dark:text-[#FCA5A5]">
            {t('caregiverSteps.step1.under18Error')}
          </Text>
        )}

        {/* Gender */}

        <Text className="mb-[8px] mt-[16px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          {t('caregiverSteps.step1.genderLabel')}
        </Text>

        <View
          className="gap-[8px]"
          accessibilityRole="radiogroup"
        >
          {[
            GENDER_OPTIONS.slice(0, 2),
            GENDER_OPTIONS.slice(2, 4),
          ].map((row, index) => (
            <View
              key={index}
              className="flex-row gap-[8px]"
            >
              {row.map((item) => {
                const selected = gender === item;

                return (
                  <Pressable
                    key={item}
                    onPress={() =>
                      onUpdate({ gender: item })
                    }
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: selected,
                    }}
                    className={`min-h-[44px] flex-1 flex-row items-center justify-center gap-[5px] rounded-[12px] border px-[8px] py-[10px] active:opacity-70 ${
                      selected
                        ? 'border-brand dark:border-[#6EE7B7] bg-care-selected dark:bg-[#203E32]'
                        : 'border-care-border dark:border-[#384B43] bg-care-canvas dark:bg-[#121816]'
                    }`}
                  >
                    {selected && (
                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                      />
                    )}

                    <Text
                      className={`shrink text-center font-inter-medium text-[13px] ${
                        selected
                          ? 'text-brand-dark dark:text-[#9CE2D0]'
                          : 'text-care-ink dark:text-[#F5F7F6]'
                      }`}
                    >
                      {t(`genderOptions.${item}` as any, { defaultValue: item })}
                    </Text>

                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        {/* Primary working language */}

        <Text className="mb-[6px] mt-[16px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          {t('caregiverSteps.step1.primaryLangLabel')}
        </Text>

        <Pressable
          onPress={() => {
            setShowDatePicker(false);

            setShowLanguages(
              (previous) => !previous
            );
          }}
          accessibilityRole="button"
          accessibilityLabel={`${t('caregiverSteps.step1.primaryLangLabel')}, ${
            selectedLanguage
              ? t(`languageNames.${selectedLanguage.name}` as any, { defaultValue: selectedLanguage.name })
              : t('shared.notSelected')
          }`}
          accessibilityState={{
            expanded: showLanguages,
          }}
          className={`min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] active:opacity-70 ${
            showLanguages
              ? 'border-brand dark:border-[#6EE7B7]'
              : 'border-care-border dark:border-[#384B43]'
          }`}
        >

          <Ionicons
            name="language-outline"
            size={19}
            color={stepPalette.dark?stepPalette.accent:'#256C78'}
          />

          <Text
            className={`flex-1 font-inter-medium text-[14px] ${
              selectedLanguage
                ? 'text-care-ink dark:text-[#F5F7F6]'
                : 'text-care-muted dark:text-[#B5C4BD]'
            }`}
          >
            {selectedLanguage
              ? `${t(`languageNames.${selectedLanguage.name}` as any, { defaultValue: selectedLanguage.name })} (${selectedLanguage.nativeName})`
              : t('shared.selectLanguage')}
          </Text>

          <Ionicons
            name={
              showLanguages
                ? 'chevron-up'
                : 'chevron-down'
            }
            size={16}
            color={stepPalette.muted}
          />

        </Pressable>

        {/* Expandable language selector */}

        {showLanguages && (
          <View
            accessibilityRole="radiogroup"
            className="mt-[8px] overflow-hidden rounded-[12px] border border-care-border dark:border-[#384B43] bg-white dark:bg-[#1C2422]"
          >
            {SUPPORTED_LANGUAGES.map(
              (item, index) => {
                const selected =
                  selectedLanguage?.code === item.code;

                return (
                  <Pressable
                    key={item.code}
                    onPress={() => {
                      onUpdate({
                        language: item.code,
                      });

                      setShowLanguages(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{
                      checked: selected,
                    }}
                    className={`min-h-[46px] flex-row items-center justify-between px-[14px] py-[10px] active:opacity-70 ${
                      selected
                        ? 'bg-care-selected dark:bg-[#203E32]'
                        : 'bg-white dark:bg-[#1C2422]'
                    } ${
                      index <
                      SUPPORTED_LANGUAGES.length - 1
                        ? 'border-b border-care-border dark:border-[#384B43]'
                        : ''
                    }`}
                  >

                    <Text
                      className={`font-inter-medium text-[13px] ${
                        selected
                          ? 'text-brand-dark dark:text-[#9CE2D0]'
                          : 'text-care-ink dark:text-[#F5F7F6]'
                      }`}
                    >
                      {t(`languageNames.${item.name}` as any, { defaultValue: item.name })} ({item.nativeName})
                    </Text>

                    {selected && (
                      <Ionicons
                        name="checkmark"
                        size={17}
                        color={stepPalette.dark?stepPalette.accent:'#0E7A67'}
                      />
                    )}

                  </Pressable>
                );
              }
            )}
          </View>
        )}

        {/* Base city */}

        <Text className="mb-[6px] mt-[16px] font-inter-semibold text-[13px] text-care-ink dark:text-[#F5F7F6]">
          {t('caregiverSteps.step1.cityLabel')}
        </Text>

        <View
          className={`min-h-[48px] flex-row items-center gap-[10px] rounded-[12px] border bg-care-canvas dark:bg-[#121816] px-[12px] ${
            focusedField === 'city'
              ? 'border-brand dark:border-[#6EE7B7]'
              : 'border-care-border dark:border-[#384B43]'
          }`}
        >
          <Ionicons
            name="location-outline"
            size={18}
            color={stepPalette.dark?stepPalette.accent:'#256C78'}
          />

          <TextInput
            className="min-h-[48px] flex-1 font-inter-regular text-[14px] text-care-ink dark:text-[#F5F7F6]"
            accessibilityLabel={t('caregiverSteps.step1.cityLabel')}
            placeholder={t('caregiverSteps.step1.cityPlaceholder')}
            placeholderTextColor={stepPalette.muted}
            value={city}
            onChangeText={(text) =>
              onUpdate({ city: text })
            }
            onFocus={() =>
              setFocusedField('city')
            }
            onBlur={() =>
              setFocusedField(null)
            }
            autoCapitalize="words"
          />
        </View>

      </View>

    </OnboardingLayout>
  );
};
