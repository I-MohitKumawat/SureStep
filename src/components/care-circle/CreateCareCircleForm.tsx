
/**
 * SureStep — src/components/care-circle/CreateCareCircleForm.tsx
 * Shared Care Circle creation interface.
 */

import React, { useState } from 'react';

import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

interface CreateCareCircleFormProps {
  name: string;
  submitting: boolean;

  onChangeName: (name: string) => void;
  onCreate: () => void;
  onBack: () => void;
}

/* Shared Care Circle illustration */

const CareCircleIllustration = () => (
  <View className="h-[126px] w-[210px] items-center justify-center">

    {/* Outer circle */}

    <View className="absolute h-[112px] w-[112px] rounded-full border border-dashed border-[#A6D5C6]" />

    {/* Top left member */}

    <View className="absolute left-[12px] top-[6px] h-[42px] w-[42px] items-center justify-center rounded-full border border-[#C1E2D5] bg-white">

      <Ionicons
        name="person-outline"
        size={22}
        color="#639E8D"
      />

    </View>

    {/* Top right member */}

    <View className="absolute right-[12px] top-[6px] h-[42px] w-[42px] items-center justify-center rounded-full border border-[#C1E2D5] bg-white">

      <Ionicons
        name="person-outline"
        size={22}
        color="#639E8D"
      />

    </View>

    {/* Bottom left member */}

    <View className="absolute bottom-[6px] left-[12px] h-[42px] w-[42px] items-center justify-center rounded-full border border-[#C1E2D5] bg-white">

      <Ionicons
        name="person-outline"
        size={22}
        color="#639E8D"
      />

    </View>

    {/* Bottom right member */}

    <View className="absolute bottom-[6px] right-[12px] h-[42px] w-[42px] items-center justify-center rounded-full border border-[#C1E2D5] bg-white">

      <Ionicons
        name="person-outline"
        size={22}
        color="#639E8D"
      />

    </View>

    {/* Central care icon */}

    <View
      className="h-[66px] w-[66px] items-center justify-center rounded-full border-[4px] border-white bg-brand"
      style={{
        shadowColor: '#0E7A67',
        shadowOpacity: 0.15,
        shadowOffset: {
          width: 0,
          height: 4,
        },
        shadowRadius: 8,
        elevation: 3,
      }}
    >

      <Ionicons
        name="heart"
        size={32}
        color="#FFFFFF"
      />

    </View>

  </View>
);

export const CreateCareCircleForm: React.FC<
  CreateCareCircleFormProps
> = ({
  name,
  submitting,
  onChangeName,
  onCreate,
  onBack,
}) => {

  const [focused, setFocused] =
    useState(false);

  const canCreate =
    name.trim().length > 0 &&
    !submitting;

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      className="flex-1 bg-[#FAF8F5]"
    >

      <KeyboardAvoidingView
        className="flex-1"
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : undefined
        }
      >

        {/* Navigation header */}

        <View className="flex-row items-center gap-[12px] px-[16px] pb-[16px] pt-[10px]">

          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            className="h-[44px] w-[44px] items-center justify-center rounded-full border border-care-border bg-white active:opacity-70"
          >

            <Ionicons
              name="arrow-back"
              size={22}
              color="#254D51"
            />

          </Pressable>

          <Text className="flex-1 font-inter-semibold text-[17px] leading-[24px] text-care-ink">
            Create Care Circle
          </Text>

        </View>

        {/* Scrollable content */}

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: 16,
            paddingBottom: 24,
          }}
        >

          <View className="w-full max-w-[520px] self-center gap-[16px]">

            {/* Inset illustration card */}

            <View className="items-center rounded-[20px] border border-[#D3E8DE] bg-[#E4F3EC] px-[20px] py-[22px]">

              <CareCircleIllustration />

              <Text className="mt-[10px] text-center font-inter-bold text-[23px] leading-[30px] text-[#254D51]">
                Better care, together.
              </Text>

              <Text className="mt-[8px] max-w-[280px] text-center font-inter-regular text-[13px] leading-[20px] text-care-muted">
                Bring family and caregivers into
                one trusted circle.
              </Text>

            </View>

            {/* Main form */}

            <View
              className="rounded-[20px] border border-care-border bg-white p-[16px]"
              style={{
                shadowColor: '#244A42',
                shadowOpacity: 0.05,
                shadowOffset: {
                  width: 0,
                  height: 3,
                },
                shadowRadius: 8,
                elevation: 2,
              }}
            >

              {/* Circle name */}

              <Text className="mb-[10px] font-inter-semibold text-[14px] text-care-ink">
                Circle name *
              </Text>

              <View
                className={`min-h-[52px] flex-row items-center gap-[10px] rounded-[12px] border bg-care-canvas px-[12px] ${
                  focused
                    ? 'border-brand'
                    : 'border-care-border'
                }`}
              >

                <Ionicons
                  name="people-outline"
                  size={21}
                  color="#0E7A67"
                />

                <TextInput
                  value={name}
                  onChangeText={onChangeName}
                  editable={!submitting}
                  accessibilityLabel="Care Circle name"
                  placeholder="e.g. Ramesh's Care Circle"
                  placeholderTextColor="#68766F"
                  autoCapitalize="words"
                  returnKeyType="done"
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  className="min-h-[52px] flex-1 font-inter-medium text-[14px] text-care-ink"
                />

              </View>

              <Text className="mt-[8px] font-inter-regular text-[12px] leading-[18px] text-care-muted">
                Choose a name everyone can recognize.
              </Text>

              <View className="my-[18px] h-px bg-care-border" />

              {/* Circle ownership information */}

              <View className="flex-row items-start gap-[12px]">

                <View className="h-[42px] w-[42px] items-center justify-center rounded-[12px] bg-care-selected">

                  <Ionicons
                    name="shield-checkmark-outline"
                    size={23}
                    color="#0E7A67"
                  />

                </View>

                <View className="flex-1">

                  <Text className="font-inter-semibold text-[13px] leading-[19px] text-care-ink">
                    You'll be the circle owner
                  </Text>

                  <Text className="mt-[4px] font-inter-regular text-[12px] leading-[18px] text-care-muted">
                    Manage members and care permissions.
                  </Text>

                </View>

              </View>

            </View>

            {/* Short invitation guidance */}

            <View className="flex-row items-start gap-[8px] px-[4px]">

              <Ionicons
                name="lock-closed-outline"
                size={16}
                color="#68766F"
              />

              <Text className="flex-1 font-inter-regular text-[12px] leading-[18px] text-care-muted">
                Invite trusted people after creating
                your circle.
              </Text>

            </View>

          </View>

        </ScrollView>

        {/* Fixed footer */}

        <View className="border-t border-care-border bg-white px-[16px] pb-[12px] pt-[16px]">

          <Pressable
            onPress={onCreate}
            disabled={!canCreate}
            accessibilityRole="button"
            accessibilityLabel="Create Care Circle"
            accessibilityState={{
              disabled: !canCreate,
              busy: submitting,
            }}
            className={`min-h-[52px] w-full max-w-[520px] flex-row items-center justify-center gap-[8px] self-center rounded-full px-[16px] ${
              canCreate || submitting
                ? 'bg-brand active:opacity-80'
                : 'bg-[#E5E0D8]'
            }`}
          >

            {submitting ? (

              <>

                <ActivityIndicator
                  size="small"
                  color="#FFFFFF"
                />

                <Text className="font-inter-semibold text-[14px] text-white">
                  Creating circle...
                </Text>

              </>

            ) : (

              <>

                <Ionicons
                  name="add-circle-outline"
                  size={22}
                  color={
                    canCreate
                      ? '#FFFFFF'
                      : '#68766F'
                  }
                />

                <Text
                  className={`font-inter-semibold text-[14px] ${
                    canCreate
                      ? 'text-white'
                      : 'text-care-muted'
                  }`}
                >
                  Create Care Circle
                </Text>

              </>

            )}

          </Pressable>

        </View>

      </KeyboardAvoidingView>

    </SafeAreaView>
  );
};
