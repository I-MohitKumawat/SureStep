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
        <SettingsText muted>{value || 'Not provided'}</SettingsText>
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
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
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
          {value.trim() || 'Not provided'}
        </Text>
      </View>
    </View>
  );
}

function DetailTags({ values, options }: { values: string[]; options: { id: string; label: string }[] }) {
  const p = useSettingsPalette();
  if (!values.length) return <SettingsText muted>Not provided</SettingsText>;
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

function ProfileOverview({ profile, photo, offline, onEdit }: {
  profile: ProfileForm;
  photo?: string | null;
  offline: boolean;
  onEdit: () => void;
}) {
  const p = useSettingsPalette();
  const hasContact = !!(profile.emergName || profile.emergPhone || profile.emergRel);
  return (
    <>
      {offline && <SettingsNotice message="You're offline. Only previously saved details are available. Connect to the internet to edit your profile." />}
      <SettingsCard style={{ padding: 20 }}>
        <View className="items-center gap-3 py-2">
          <SettingsAvatar name={profile.name || 'Your profile'} uri={photo} size={84} />
          <Text className="font-inter-semibold text-[23px] leading-[30px] text-center" style={{ color: p.text }}>
            {profile.name || 'Your profile'}
          </Text>
          {!!profile.city && <View className="flex-row items-center gap-1"><Ionicons name="location-outline" size={17} color={p.muted} /><Text className="font-inter-regular text-[14px]" style={{ color: p.muted }}>{profile.city}</Text></View>}
        </View>
        <SettingsButton label="Edit details" icon="create-outline" onPress={onEdit} disabled={offline} />
      </SettingsCard>
      <SettingsCard>
        <SettingsHeading>About me</SettingsHeading>
        <DetailRow icon="calendar-outline" label="Date of birth" value={displayDate(profile.dob)} />
        <SettingsDivider />
        <DetailRow icon="person-outline" label="Gender" value={profile.gender} />
        <SettingsDivider />
        <DetailRow icon="globe-outline" label="Preferred language" value={displayOption(profile.language, CORE_SUPPORTED_LANGUAGES.map(v => ({ id: v.code, label: v.name })))} />
      </SettingsCard>
      {!offline && <>
        <SettingsCard>
          <SettingsHeading>Living situation</SettingsHeading>
          <DetailRow icon="location-outline" label="City" value={profile.city} />
          <SettingsDivider />
          <DetailRow icon="home-outline" label="Living arrangement" value={displayOption(profile.living, LIVING_OPTIONS)} />
        </SettingsCard>
        <SettingsCard>
          <SettingsHeading>Care needs</SettingsHeading>
          <DetailTags values={profile.careNeeds} options={CARE_NEEDS_OPTIONS} />
        </SettingsCard>
        <SettingsCard>
          <SettingsHeading>Safety concerns</SettingsHeading>
          <DetailTags values={profile.safetyConcerns} options={SAFETY_CONCERNS_OPTIONS} />
        </SettingsCard>
      </>}
      <SettingsCard>
        <SettingsHeading>Emergency contact</SettingsHeading>
        {hasContact ? <>
          <DetailRow icon="person-outline" label="Name" value={profile.emergName} />
          <SettingsDivider />
          <DetailRow icon="call-outline" label="Phone number" value={profile.emergPhone} />
          <SettingsDivider />
          <DetailRow icon="people-outline" label="Relationship" value={profile.emergRel} />
        </> : <SettingsText muted>{offline ? 'No cached emergency contact available.' : 'No emergency contact provided.'}</SettingsText>}
      </SettingsCard>
    </>
  );
}

export const PatientPersonalDetailsScreen: React.FC<Props> = ({ navigation }) => {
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
      setError('Sign in to view your personal details.');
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
        setError('Could not load your details. Try again before editing.');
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
      setError('Enter your full name.');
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
      setError('Enter a valid date of birth in YYYY-MM-DD format.');
      return;
    }
    const cleanEmergPhone = form.emergPhone.trim();
    if (cleanEmergPhone) {
      const digits = cleanEmergPhone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        setError('Enter a valid emergency contact phone number (7–15 digits) or leave it blank.');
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
      Alert.alert('Saved', 'Your personal details have been updated.');
    } catch (e: any) {
      setError(e?.response?.data?.error?.message || 'Could not update your details.');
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
          {options.find((o) => o.id === form[key])?.label || form[key] || 'Not provided'}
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
          'Not provided'}
      </SettingsText>
    );

  return (
    <SettingsPage
      title="Personal details"
      subtitle={editing ? 'Update only what you want to change.' : 'Your profile and care information.'}
      patientId={patientId || null}
      onBack={() => {
        if (!saving) navigation.goBack();
      }}
      footer={
        saved && editing && !isOfflineMode ? (
          <View className="gap-2">
            {error && <SettingsNotice error message={error} />}
            <SettingsButton label="Save changes" icon="checkmark-outline" busy={saving} onPress={() => void save()} />
            <SettingsButton
              secondary
              label="Cancel"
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
          <SettingsText muted>Loading details…</SettingsText>
        </SettingsCard>
      ) : !saved ? (
        <SettingsCard>
          <SettingsNotice error message={error || 'Details unavailable.'} />
          <SettingsButton secondary label="Try again" onPress={() => void load(true)} />
        </SettingsCard>
      ) : !editing || isOfflineMode ? (
        <ProfileOverview
          profile={saved}
          photo={user?.photo_url}
          offline={isOfflineMode}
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
            <SettingsHeading>About me</SettingsHeading>
            {field('name', 'Full name')}
            {field('dob', 'Date of birth', 'YYYY-MM-DD')}
            {choiceList(
              'gender',
              'Gender',
              GENDER_OPTIONS.map((v) => ({ id: v, label: v })),
            )}
            {choiceList(
              'language',
              'Preferred language',
              CORE_SUPPORTED_LANGUAGES.map((v) => ({ id: v.code, label: v.name })),
            )}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>Living situation</SettingsHeading>
            {field('city', 'City')}
            {choiceList('living', 'Living arrangement', LIVING_OPTIONS)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>Care needs</SettingsHeading>
            {multi('careNeeds', CARE_NEEDS_OPTIONS)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>Safety concerns</SettingsHeading>
            {multi('safetyConcerns', SAFETY_CONCERNS_OPTIONS)}
          </SettingsCard>
          <SettingsCard>
            <SettingsHeading>Emergency contact</SettingsHeading>
            <SettingsText muted>
              Optional contact information. Leave fields blank to remove an existing contact.
            </SettingsText>
            {field('emergName', 'Name')}
            {field('emergPhone', 'Phone number', undefined, true)}
            {field('emergRel', 'Relationship')}
          </SettingsCard>
        </>
      )}
    </SettingsPage>
  );
};
