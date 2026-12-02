import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, View } from 'react-native';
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

export const PatientPersonalDetailsScreen: React.FC<Props> = ({ navigation }) => {
  const p = useSettingsPalette();
  const { user, refreshUser } = useAuth();
  const patientId = user?.id || '';

  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [saved, setSaved] = useState<ProfileForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const seq = useRef(0);
  const savingRef = useRef(false);

  const load = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    setError(null);
    setSaved(null);
    setEditing(false);
    setForm(EMPTY);

    if (!patientId) {
      setError('Sign in to view your personal details.');
      setLoading(false);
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
        name: data.name || user?.name || '',
        dob: data.date_of_birth ? String(data.date_of_birth).split('T')[0] : '',
        gender: data.gender || '',
        language: resolveLanguageCode(data.preferred_language || user?.preferred_language),
        city: data.city || user?.city || '',
        living: data.living_arrangement || '',
        careNeeds: Array.isArray(data.care_needs) ? data.care_needs : [],
        safetyConcerns: Array.isArray(data.safety_concerns) ? data.safety_concerns : [],
        emergName: data.emergency_contact_name || '',
        emergPhone: data.emergency_contact_phone || '',
        emergRel: data.emergency_contact_relation || '',
      };
      if (id === seq.current) {
        setForm(next);
        setSaved(next);
      }
    } catch {
      if (id === seq.current) {
        setError('Could not load your details. Try again before editing.');
      }
    } finally {
      if (id === seq.current) {
        setLoading(false);
      }
    }
  }, [patientId, user?.name, user?.city, user?.preferred_language]);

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
    if (!saved || !editing || savingRef.current) return;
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
        saved && editing ? (
          <View className="gap-2">
            <SettingsButton label="Save changes" busy={saving} onPress={() => void save()} />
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
          <SettingsButton secondary label="Try again" onPress={() => void load()} />
        </SettingsCard>
      ) : (
        <>
          {!editing && (
            <SettingsButton
              label="Edit details"
              icon="create-outline"
              secondary
              onPress={() => setEditing(true)}
            />
          )}
          {error && <SettingsNotice error message={error} />}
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
