import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import type { PatientStackParams } from '../../types/navigation.types';
import { SettingsPage, SettingsCard, SettingsChoice, SettingsNotice } from '../../components/patient/settings/PatientSettingsUI';
import { useAppTranslation } from '../../i18n';
import { getAvailableAppLocales, getAppLocaleOption, type ReleasedAppLocale } from '../../i18n/config';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientLanguageScreen'>;

export const PatientLanguageScreen: React.FC<Props> = ({ navigation }) => {
  const { user, appLocale, changeAppLocale } = useAuth();
  const { t } = useAppTranslation(['patient', 'common', 'errors']);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const locales = getAvailableAppLocales();
  const activeOption = getAppLocaleOption(appLocale);

  const handleSelect = async (code: ReleasedAppLocale) => {
    if (saving || code === appLocale) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await changeAppLocale(code);
      const label = getAppLocaleOption(updated).nativeLabel;
      setNotice(t('patient:language.savedSuccess', { language: label }));
    } catch {
      setError(t('errors:GENERIC'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPage
      title={t('patient:language.title')}
      subtitle={t('patient:language.subtitle')}
      patientId={user?.id || null}
      onBack={() => navigation.goBack()}
    >
      <SettingsCard>
        {locales.map((lang) => (
          <SettingsChoice
            key={lang.code}
            label={lang.nativeLabel}
            detail={`${lang.englishLabel}${lang.code === appLocale ? ` · ${t('patient:language.activeLabel', { language: lang.nativeLabel })}` : lang.reviewStatus === 'NEEDS_NATIVE_REVIEW' ? ` · ${t('common:language.reviewBadge')}` : ''}`}
            selected={appLocale === lang.code}
            disabled={saving}
            onPress={() => void handleSelect(lang.code as ReleasedAppLocale)}
          />
        ))}
      </SettingsCard>
      {error && <SettingsNotice error message={error} />}
      {notice && <SettingsNotice message={notice} />}
      <SettingsNotice
        message={`${t('common:language.switchInstantNote')} ${t('common:language.englishAlwaysAvailable')} ${t('patient:language.phase1Note')}`}
      />
      <SettingsNotice
        message={t('patient:language.activeLabel', { language: activeOption.nativeLabel })}
      />
    </SettingsPage>
  );
};
