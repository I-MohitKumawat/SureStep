
/**
 * SureStep — src/screens/family/CreateCareCircleScreen.tsx
 * Family Care Circle creation screen.
 */

import React, { useState } from 'react';
import { Alert } from 'react-native';

import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack';

import type {
  FamilyStackParams,
} from '../../types/navigation.types';

import {
  useFamilyContext,
} from '../../context/FamilyContext';

import {
  createCareCircle,
} from '../../services/careCircleService';

import {
  CreateCareCircleForm,
} from '../../components/care-circle/CreateCareCircleForm';

type Props = NativeStackScreenProps<
  FamilyStackParams,
  'CreateCareCircleScreen'
>;

export const CreateCareCircleScreen: React.FC<
  Props
> = ({ navigation }) => {

  const {
    reloadFamilyData,
    setActiveCircleId,
  } = useFamilyContext();

  const [name, setName] =
    useState('');

  const [submitting, setSubmitting] =
    useState(false);

  /* Existing creation logic retained */

  const handleCreate = async () => {
    const trimmed = name.trim();

    if (!trimmed) {
      Alert.alert(
        'Required',
        'Please enter a name for your Care Circle.'
      );

      return;
    }

    try {
      setSubmitting(true);

      const newCircle =
        await createCareCircle(trimmed);

      if (newCircle?.id) {
        setActiveCircleId(newCircle.id);
      }

      await reloadFamilyData();

      Alert.alert(
        'Circle created',
        `"${trimmed}" has been created successfully.`
      );

      navigation.goBack();

    } catch (err: any) {

      const errCode =
        err?.response?.data?.code ||
        err?.code ||
        '';

      const errMsg =
        err?.response?.data?.error ||
        err?.message ||
        '';

      if (
        errCode === 'ACTIVE_CIRCLE_EXISTS' ||
        errMsg.includes('already') ||
        errMsg.includes('active Care Circle') ||
        errMsg.includes('active Circle')
      ) {

        await reloadFamilyData();

        Alert.alert(
          'Active circle loaded',
          'Your active Care Circle has been retrieved.'
        );

        navigation.goBack();

      } else {

        // Preserve error details for debugging.
        // Show a friendly message in the UI.

        console.warn(
          '[CreateCareCircle] Creation failed:',
          errCode,
          errMsg
        );

        Alert.alert(
          "Couldn't create Care Circle",
          'Please try again.'
        );

      }

    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CreateCareCircleForm
      name={name}
      submitting={submitting}
      onChangeName={setName}
      onCreate={handleCreate}
      onBack={() => navigation.goBack()}
    />
  );
};
