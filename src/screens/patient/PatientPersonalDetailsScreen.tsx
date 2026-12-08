import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { getPatientProfile, updatePatientProfile } from '../../services/userService';
import {
  CORE_SUPPORTED_LANGUAGES,
  DEFAULT_LANGUAGE_CODE,
  resolveLanguageCode,
} from '../../constants/languages';
import type { PatientStackParams } from '../../types/navigation.types';
import {
  SettingsPage,
  SettingsCard,
  SettingsHeading,
  SettingsText,
  SettingsChoice,
  SettingsButton,
  SettingsNotice,
  SettingsAvatar,
  SettingsDivider,
  type SettingsIcon,
  useSettingsPalette,
} from '../../components/patient/settings/PatientSettingsUI';
import i18n, { useAppTranslation } from '../../i18n';
import { formatLocalizedDate } from '../../i18n/formatting';
import { translateApiError } from '../../i18n/errorMap';

type Props = NativeStackScreenProps<PatientStackParams, 'PatientPersonalDetailsScreen'>;

const GENDER_OPTIONS = ['Male', 'Female', 'Other', 'Prefer not to say'];
const LIVING_OPTIONS = [
  { id: 'ALONE', label: 'Living Alone' },
  { id: 'WITH_SPOUSE', label: 'With Spouse / Partner' },
  { id: 'WITH_FAMILY', label: 'With Family / Children' },
  { id: 'WITH_CAREGIVER', label: 'With In-Home Caregiver' },
  { id: 'ASSISTED_LIVING', label: 'Assisted Living Facility' },
  { id: 'OTHER', label: 'Other Arrangement' },
];

const CARE_NEEDS_OPTIONS = [
  { id: 'medications', label: 'Medication Reminders' },
  { id: 'meals', label: 'Meal Tracking' },
  { id: 'hydration', label: 'Hydration Tracking' },
  { id: 'safety_navigation', label: 'Safe Navigation / Wandering' },
  { id: 'orientation', label: 'Orientation & Time' },
  { id: 'mobility', label: 'Mobility & Walking' },
];

const SAFETY_CONCERNS_OPTIONS = [
  { id: 'none', label: 'None / Low Risk' },
  { id: 'wandering', label: 'Wandering / Leaving Home' },
  { id: 'fall_risk', label: 'Fall Risk' },
  { id: 'disorientation_dusk', label: 'Disorientation at Dusk' },
  { id: 'forgetting_appliances', label: 'Stove / Appliance Safety' },
];

type ProfileForm = {
  name: string;
  dob: string;
  gender: string;
  language: string;
  city: string;
  living: string;
  careNeeds: string[];
  safetyConcerns: string[];
  emergName: string;
  emergPhone: string;
  emergRel: string;
};

const EMPTY: ProfileForm = {
  name: '',
  dob: '',
  gender: '',
  language: DEFAULT_LANGUAGE_CODE,
  city: '',
  living: '',
  careNeeds: [],
  safetyConcerns: [],
  emergName: '',
  emergPhone: '',
  emergRel: '',
};

function Field({
  label,
  value,
  onChange,
  editable,
  placeholder,
  phone = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  editable: boolean;
  placeholder?: string;
  phone?: boolean;
}) {
  const p = useSettingsPalette();
  return (
    <View className="gap-1">
      <Text className="font-inter-medium text-[14px]" style={{ color: p.text }}>
        {label}
      </Text>
      {editable ? (
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={p.muted}
          keyboardType={phone ? 'phone-pad' : 'default'}
          className="min-h-[50px] rounded-[12px] border px-3 py-3 font-inter-regular text-[15px]"
          style={{ backgroundColor: p.soft, borderColor: p.border, color: p.text }}
        />
      ) : (
        <SettingsText muted>{value || i18n.t('patient:personalDetails.notProvided')}</SettingsText>
      )}
    </View>
  );
}

function displayOption(value: string, options: { id: string; label: string }[]) {
  return options.find((item) => item.id === value)?.label || value.replace(/_/g, ' ');
}

function displayDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return value;
  return formatLocalizedDate(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function DetailRow({ icon, label, value }: { icon: SettingsIcon; label: string; value: string }) {
  const p = useSettingsPalette();
  return (
    <View className="flex-row items-center gap-3 py-1">
      <View className="w-10 h-10 rounded-xl items-center justify-center" style={{ backgroundColor: p.soft }}>
        <Ionicons name={icon} size={21} color={p.accent} />
      </View>
      <View className="flex-1 gap-1">
        <Text className="font-inter-regular text-[13px]" style={{ color: p.muted }}>{label}</Text>
        <Text className="font-inter-medium text-[16px] leading-[23px]" style={{ color: value.trim() ? p.text : p.muted }}>
          {value.trim() || i18n.t('patient:personalDetails.notProvided')}
        </Text>
      </View>
    </View>
  );
}

function DetailTags({ values, options }: { values: string[]; options: { id: string; label: string }[] }) {
  const p = useSettingsPalette();
  if (!values.length) return <SettingsText muted>{i18n.t('patient:personalDetails.notProvided')}</SettingsText>;
  return (
    <View className="flex-row flex-wrap gap-2">
      {Array.from(new Set(values)).map((value) => (
        <View key={value} className="rounded-xl px-3 py-2" style={{ backgroundColor: p.tint, maxWidth: '100%' }}>
          <Text className="font-inter-medium text-[14px] leading-[21px]" style={{ color: p.text }}>
            {displayOption(value, options)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function ProfileOverview({
  profile,
  photo,
  offline,
  onEdit,
  livingOptions,
  careNeedsOptions,
  safetyConcernsOptions,
}: {
  profile: ProfileForm;
  photo?: string | null;
  offline: boolean;
  onEdit: () => void;
  livingOptions: { id: string; label: string }[];
  careNeedsOptions: { id: string; label: string }[];
  safetyConcernsOptions: { id: string; label: string }[];
}) {
  const { t } = useAppTranslation('patient');
  const p = useSettingsPalette();
  const hasContact = !!(profile.emergName || profile.emergPhone || profile.emergRel);
  return (
    <>
      {offline && <SettingsNotice message={t('personalDetails.offlineBanner')} />}
      <SettingsCard style={{ padding: 20 }}>
        <View className="items-center gap-3 py-2">
          <SettingsAvatar name={profile.name || t('personalDetails.yourProfileFallback')} uri={photo} size={84} />
          <Text className="font-inter-semibold text-[23px] leading-[30px] text-center" style={{ color: p.text }}>
            {profile.name || t('personalDetails.yourProfileFallback')}
          </Text>
          {!!profile.city && <View className="flex-row items-center gap-1"><Ionicons name="location-outline" size={17} color={p.muted} /><Text className="font-inter-regular text-[14px]" style={{ color: p.muted }}>{profile.city}</Text></View>}
        </View>
        <SettingsButton label={t('personalDetails.editDetails')} icon="create-outline" onPress={onEdit} disabled={offline} />
      </SettingsCard>
      <SettingsCard>
        <SettingsHeading>{t('personalDetails.aboutMe')}</SettingsHeading>
        <DetailRow icon="calendar-outline" label={t('personalDetails.dob')} value={displayDate(profile.dob)} />
        <SettingsDivider />
        <DetailRow
          icon="person-outline"
          label={t('personalDetails.gender')}
          value={
            profile.gender
              ? (t as any)(`personalDetails.genders.${profile.gender}`, { defaultValue: profile.gender })
              : ''
          }
        />
        <SettingsDivider />
        <DetailRow icon="globe-outline" label={t('personalDetails.preferredLanguage')} value={displayOption(profile.language, CORE_SUPPORTED_LANGUAGES.map(v => ({ id: v.code, label: `${v.nativeName} (${v.name})` })))} />
      </SettingsCard>
      {!offline && <>
        <SettingsCard>
          <SettingsHeading>{t('personalDetails.livingSituation')}</SettingsHeading>
          <DetailRow icon="location-outline" label={t('personalDetails.city')} value={profile.city} />
          <SettingsDivider />
          <DetailRow icon="home-outline" label={t('personalDetails.livingArrangement')} value={displayOption(profile.living, livingOptions)} />
        </SettingsCard>
        <SettingsCard>
          <SettingsHeading>{t('personalDetails.careNeeds')}</SettingsHeading>
          <DetailTags values={profile.careNeeds} options={careNeedsOptions} />
        </SettingsCard>
        <SettingsCard>
          <SettingsHeading>{t('personalDetails.safetyConcerns')}</SettingsHeading>
          <DetailTags values={profile.safetyConcerns} options={safetyConcernsOptions} />
        </SettingsCard>
      </>}
      <SettingsCard>
        <SettingsHeading>{t('personalDetails.emergencyContact')}</SettingsHeading>
        {hasContact ? <>
          <DetailRow icon="person-outline" label={t('personalDetails.contactName')} value={profile.emergName} />
          <SettingsDivider />
          <DetailRow icon="call-outline" label={t('personalDetails.phoneNumber')} value={profile.emergPhone} />
          <SettingsDivider />
          <DetailRow icon="people-outline" label={t('personalDetails.relationship')} value={profile.emergRel} />
        </> : <SettingsText muted>{offline ? t('personalDetails.noCachedEmergency') : t('personalDetails.noEmergencyProvided')}</SettingsText>}
      </SettingsCard>
    </>
  );
}

export const PatientPersonalDetailsScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useAppTranslation('patient');
  const p = useSettingsPalette();
  const {
    user,
    isOfflineMode,
    offlineEmergencyContact,
    cacheEmergencyContactSnapshot,
    refreshUser,
  } = useAuth();
  const patientId = user?.id || '';

  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [saved, setSaved] = useState<ProfileForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seq = useRef(0);
  const savingRef = useRef(false);
  const editingRef = useRef(false);
  const savedRef = useRef<ProfileForm | null>(null);
  const loadedPatientIdRef = useRef('');
  const contextLatestRef = useRef({
    user,
    offlineEmergencyContact,
    cacheEmergencyContactSnapshot,
  });
  contextLatestRef.current = {
    user,
    offlineEmergencyContact,
    cacheEmergencyContactSnapshot,
  };
  editingRef.current = editing;
  savedRef.current = saved;

  const load = useCallback(async (forceReset = false) => {
    const id = ++seq.current;
    const patientChanged = loadedPatientIdRef.current !== patientId;
    if (patientChanged) {
      loadedPatientIdRef.current = patientId;
      editingRef.current = false;
      savedRef.current = null;
      setEditing(false);
      setSaved(null);
      setForm(EMPTY);
    }

    const preserveDraft = !forceReset && !patientChanged && editingRef.current;
    if (forceReset) {
      editingRef.current = false;
      setEditing(false);
      setSaved(null);
      setForm(EMPTY);
    }

    if (!savedRef.current || forceReset || patientChanged) {
      setLoading(true);
    }
    setError(null);

    if (!patientId) {
      setError(i18n.t('patient:personalDetails.signInPrompt'));
      setLoading(false);
      return;
    }

    const {
      user: currentUser,
      offlineEmergencyContact: cachedEmergency,
      cacheEmergencyContactSnapshot: persistEmergencySnapshot,
    } = contextLatestRef.current;

    if (isOfflineMode) {
      const offlineForm: ProfileForm = {
        ...EMPTY,
        name: currentUser?.name || '',
        dob: currentUser?.date_of_birth ? String(currentUser.date_of_birth).split('T')[0] : '',
        gender: currentUser?.gender || '',
        language: resolveLanguageCode(currentUser?.preferred_language),
        city: currentUser?.city || '',
        emergName: cachedEmergency?.emergency_contact_name || '',
        emergPhone: cachedEmergency?.emergency_contact_phone || '',
        emergRel: cachedEmergency?.emergency_contact_relation || '',
      };
      if (id === seq.current) {
        setSaved(offlineForm);
        if (!preserveDraft) {
          setForm(offlineForm);
        }
        setLoading(false);
      }
      return;
    }

    try {
      const res = await getPatientProfile(patientId);
      const data =
        res?.data?.data?.profile ||
        res?.data?.profile ||
        res?.data?.data ||
        res?.data ||
        res;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Invalid profile');
      }
      const next: ProfileForm = {
        name: data.name || currentUser?.name || '',
        dob: data.date_of_birth ? String(data.date_of_birth).split('T')[0] : '',
        gender: data.gender || '',
        language: resolveLanguageCode(data.preferred_language || currentUser?.preferred_language),
        city: data.city || currentUser?.city || '',
        living: data.living_arrangement || '',
        careNeeds: Array.isArray(data.care_needs) ? data.care_needs : [],
        safetyConcerns: Array.isArray(data.safety_concerns) ? data.safety_concerns : [],
        emergName: data.emergency_contact_name || '',
        emergPhone: data.emergency_contact_phone || '',
        emergRel: data.emergency_contact_relation || '',
      };
      if (id === seq.current) {
        setSaved(next);
        if (!preserveDraft) {
          setForm(next);
        }
        const nextEmergName = next.emergName || null;
        const nextEmergPhone = next.emergPhone || null;
        const nextEmergRel = next.emergRel || null;
        if (
          !cachedEmergency ||
          cachedEmergency.emergency_contact_name !== nextEmergName ||
          cachedEmergency.emergency_contact_phone !== nextEmergPhone ||
          cachedEmergency.emergency_contact_relation !== nextEmergRel
        ) {
          void persistEmergencySnapshot({
            emergency_contact_name: nextEmergName,
            emergency_contact_phone: nextEmergPhone,
            emergency_contact_relation: nextEmergRel,
          });
        }
      }
    } catch {
      if (id === seq.current && !savedRef.current) {
        setError(i18n.t('patient:personalDetails.loadError'));
      }
    } finally {
      if (id === seq.current) {
        setLoading(false);
      }
    }
  }, [patientId, isOfflineMode]);

  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);

  const change = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const toggle = (key: 'careNeeds' | 'safetyConcerns', id: string) =>
    setForm((prev) => {
      const a = prev[key];
      const next = a.includes(id) ? a.filter((x) => x !== id) : [...a, id];
      return {
        ...prev,
        [key]:
          key === 'safetyConcerns' && !a.includes(id)
            ? id === 'none'
              ? ['none']
              : next.filter((x) => x !== 'none')
            : next,
      };
    });

  const save = async () => {
    if (!saved || !editing || savingRef.current || isOfflineMode) return;
    if (!form.name.trim()) {
      setError(t('personalDetails.nameRequired'));
      return;
    }
    const cleanDob = form.dob.trim();
    if (
      cleanDob &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDob) ||
        !Number.isFinite(Date.parse(cleanDob)) ||
        new Date(cleanDob).toISOString().slice(0, 10) !== cleanDob ||
        new Date(cleanDob) > new Date())
    ) {
      setError(t('personalDetails.invalidDob'));
      return;
    }
    const cleanEmergPhone = form.emergPhone.trim();
    if (cleanEmergPhone) {
      const digits = cleanEmergPhone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        setError(t('personalDetails.invalidEmergPhone'));
        return;
      }
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await updatePatientProfile({
        name: form.name.trim(),
        date_of_birth: cleanDob || null,
        gender: form.gender || null,
        preferred_language: resolveLanguageCode(form.language),
        city: form.city.trim() || null,
        living_arrangement: form.living || null,
        care_needs: form.careNeeds,
        safety_concerns: form.safetyConcerns,
        emergency_contact_name: form.emergName.trim() || null,
        emergency_contact_phone: cleanEmergPhone || null,
        emergency_contact_relation: form.emergRel.trim() || null,
      });
      await cacheEmergencyContactSnapshot({
        emergency_contact_name: form.emergName.trim() || null,
        emergency_contact_phone: cleanEmergPhone || null,
        emergency_contact_relation: form.emergRel.trim() || null,
      });
      setSaved({
        ...form,
        name: form.name.trim(),
        dob: cleanDob,
        city: form.city.trim(),
        emergName: form.emergName.trim(),
        emergPhone: cleanEmergPhone,
        emergRel: form.emergRel.trim(),
      });
      setEditing(false);
      await refreshUser();
      Alert.alert(t('personalDetails.savedTitle'), t('personalDetails.savedBody'));
    } catch (e: any) {
      setError(translateApiError(e, t, 'patient:personalDetails.updateErrorFallback'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const field = (
    key: 'name' | 'dob' | 'city' | 'emergName' | 'emergPhone' | 'emergRel',
    label: string,
    placeholder?: string,
    phone?: boolean,
  ) => (
    <Field
      label={label}
      value={form[key]}
      onChange={(v) => change(key, v)}
      editable={editing && !saving}
      placeholder={placeholder}
      phone={phone}
    />
  );

  const choiceList = (
    key: 'gender' | 'language' | 'living',
    label: string,
    options: { id: string; label: string }[],
  ) => (
    <View className="gap-2">
      <SettingsText>{label}</SettingsText>
      {editing ? (
        options.map((o) => (
          <SettingsChoice
            key={o.id}
            label={o.label}
            selected={form[key] === o.id}
            disabled={saving}
            onPress={() => change(key, o.id)}
          />
        ))
      ) : (
        <SettingsText muted>
          {options.find((o) => o.id === form[key])?.label || form[key] || t('personalDetails.notProvided')}
        </SettingsText>
      )}
    </View>
  );

  const multi = (
    key: 'careNeeds' | 'safetyConcerns',
    options: { id: string; label: string }[],
  ) =>
    editing ? (
      <View className="gap-2">
        {options.map((o) => (
          <SettingsChoice
            key={o.id}
            label={o.label}
            selected={form[key].includes(o.id)}
            disabled={saving}
            multiple
            onPress={() => toggle(key, o.id)}
          />
        ))}
        {form[key]
          .filter((id) => !options.some((o) => o.id === id))
          .map((id) => (
            <SettingsText key={id} muted>
              {id}
            </SettingsText>
          ))}
      </View>
    ) : (
      <SettingsText muted>
        {form[key].map((id) => options.find((o) => o.id === id)?.label || id).join(', ') ||
          t('personalDetails.notProvided')}
      </SettingsText>
    );

  const translatedLivingOptions = LIVING_OPTIONS.map((o) => ({
    id: o.id,
    label: (t as any)(`personalDetails.living.${o.id}`, { defaultValue: o.label }),
  }));
  const translatedCareNeedsOptions = CARE_NEEDS_OPTIONS.map((o) => ({
    id: o.id,
    label: (t as any)(`personalDetails.needs.${o.id}`, { defaultValue: o.label }),
  }));
  const translatedSafetyConcernsOptions = SAFETY_CONCERNS_OPTIONS.map((o) => ({
    id: o.id,
    label: (t as any)(`personalDetails.safety.${o.id}`, { defaultValue: o.label }),
  }));

  return (
    <SettingsPage
      title={t('personalDetails.title')}
      subtitle={editing ? t('personalDetails.subtitleEdit') : t('personalDetails.subtitleView')}
      patientId={patientId || null}
      onBack={() => {
        if (!saving) navigation.goBack();
      }}
      footer={
        saved && editing && !isOfflineMode ? (
          <View className="gap-2">
            {error && <SettingsNotice error message={error} />}
            <SettingsButton label={t('common:actions.saveChanges')} icon="checkmark-outline" busy={saving} onPress={() => void save()} />
            <SettingsButton
              secondary
              label={t('common:actions.cancel')}
              disabled={saving}
              onPress={() => {
                setForm(saved);
                setEditing(false);
                setError(null);
              }}
            />
          </View>
        ) : undefined
      }
    >
      {loading ? (
        <SettingsCard>
          <ActivityIndicator color={p.accent} />
          <SettingsText muted>{t('personalDetails.loadingDetails')}</SettingsText>
        </SettingsCard>
      ) : !saved ? (
        <SettingsCard>
          <SettingsNotice error message={error || t('personalDetails.detailsUnavailable')} />
          <SettingsButton secondary label={t('common:actions.tryAgain')} onPress={() => void load(true)} />
        </SettingsCard>
      ) : !editing || isOfflineMode ? (
        <ProfileOverview
          profile={saved}
          photo={user?.photo_url}
          offline={isOfflineMode}
          livingOptions={translatedLivingOptions}
          careNeedsOptions={translatedCareNeedsOptions}
          safetyConcernsOptions={translatedSafetyConcernsOptions}
          onEdit={() => {
            if (isOfflineMode) return;
            setForm(saved);
            setError(null);
            setEditing(true);
          }}
        />
      ) : (
        <>
          <SettingsCard>
            <SettingsHeading>{t('personalDetails.aboutMe')}</SettingsHeading>
            {field('name', t('personalDetails.fullName'))}
            {field('dob', t('personalDetails.dob'), t('personalDetails.dobPlaceholder'))}
            {choiceList(
              'gender',
              t('personalDetails.gender'),
              GENDER_OPTIONS.map((v) => ({
                id: v,
                label: (t as any)(`personalDetails.genders.${v}`, { defaultValue: v }),
              })),
            )}
            {choiceList(
              'language',
              t('personalDetails.preferredLanguage'),
              CORE_SUPPORTED_LANGUAGES.map((v) => ({ id: v.code, label: `${v.nativeName} (${v.name})` })),
            )}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>{t('personalDetails.livingSituation')}</SettingsHeading>
            {field('city', t('personalDetails.city'))}
            {choiceList('living', t('personalDetails.livingArrangement'), translatedLivingOptions)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>{t('personalDetails.careNeeds')}</SettingsHeading>
            {multi('careNeeds', translatedCareNeedsOptions)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>{t('personalDetails.safetyConcerns')}</SettingsHeading>
            {multi('safetyConcerns', translatedSafetyConcernsOptions)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>{t('personalDetails.emergencyContact')}</SettingsHeading>
            <SettingsText muted>
              {t('personalDetails.emergencyOptionalHint')}
            </SettingsText>
            {field('emergName', t('personalDetails.contactName'))}
            {field('emergPhone', t('personalDetails.phoneNumber'), undefined, true)}
            {field('emergRel', t('personalDetails.relationship'))}
          </SettingsCard>
        </>
      )}
    </SettingsPage>
  );
};
