/**
 * CaregiverProfileEditScreen.tsx
 * Allows a caregiver to edit their professional profile post-setup.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Pressable,
  ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
// Navigation types migrated to src/types/navigation.types.ts
import type { CaregiverStackParams } from '../../types/navigation.types';
// useUserProfile removed — use useAuth() from src/context/AuthContext instead
import { useAuth } from '../../context/AuthContext';
import { updateCaregiverProfile, updateMe, uploadProfilePhoto } from '../../services/userService';
import { SHIFT_OPTIONS } from '../../types/care.types';
import {
  SPECIALIZATION_OPTIONS,
  getTranslatedTaxonomyOptions,
  normalizeShiftIds,
  normalizeSpecializationIds,
  type TaxonomyOption,
} from '../../constants/careTaxonomy';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { AuthorizedAvatarImage } from '../../components/shared/AuthorizedAvatarImage';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { F } from '../../theme/fonts';
import { marketplace, marketplaceError } from '../../services/marketplaceService';
import type { AvailabilityStatus, CaregiverReadinessDTO, CaregiverSelfProfileDTO } from '../../types/marketplace.types';
import { TRANSPORTATION_MODE_OPTIONS, PROFESSIONAL_ROLE_OPTIONS } from '../../constants/careTaxonomy';
import { CAPABILITY_OPTIONS } from '../../types/care.types';
import { useAppTranslation } from '../../i18n';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverProfileEditScreen'>;

const LANGUAGES = ['English','Hindi','Kannada','Tamil','Telugu','Malayalam','Bengali'];

function Chips({
  options,
  selected,
  onToggle,
}: {
  options: Array<string | TaxonomyOption>;
  selected: string[];
  onToggle: (v: string) => void;
}) {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  return (
    <View style={s.chips}>
      {options.map(opt => {
        const id = typeof opt === 'string' ? opt : opt.id;
        const label = typeof opt === 'string' ? opt : opt.label;
        const on = selected.includes(id);
        return (
          <Pressable key={id} onPress={() => onToggle(id)} style={[s.chip, on && s.chipOn]}>
            <Text style={[s.chipTxt, on && s.chipTxtOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({ label, value, onChange }: { label:string; value:number; onChange:(v:number)=>void }) {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  return (
    <View style={s.stepperRow}>
      <Text style={s.stepperLbl}>{label}</Text>
      <View style={s.stepperCtrl}>
        <Pressable style={s.stepperBtn} onPress={() => onChange(Math.max(0, value-1))}>
          <Text style={s.stepperBtnT}>−</Text>
        </Pressable>
        <Text style={s.stepperVal}>{value}</Text>
        <Pressable style={s.stepperBtn} onPress={() => onChange(value+1)}>
          <Text style={s.stepperBtnT}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function ToggleRow({ label, sub, value, onChange }: { label:string; sub?:string; value:boolean; onChange:(v:boolean)=>void }) {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  return (
    <View style={s.toggleRow}>
      <View style={{ flex:1 }}>
        <Text style={s.toggleLbl}>{label}</Text>
        {sub && <Text style={s.toggleSub}>{sub}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false:'#D1D5DB', true: C.primary }} thumbColor="#fff" />
    </View>
  );
}

function Dropdown({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: string;
  options: Array<{ id: string; label: string }>;
  onSelect: (id: string) => void;
}) {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  const [open, setOpen] = useState(false);
  const selectedLabel = options.find((o) => o.id === value)?.label || '';
  return (
    <View style={{ marginBottom: 14 }}>
      <Pressable style={s.fWrap} onPress={() => setOpen((p) => !p)}>
        {selectedLabel ? <Text style={s.fLbl}>{label}</Text> : null}
        <View style={s.fRow}>
          <Text style={[s.fInput, !selectedLabel && { color: C.textMuted }]}>{selectedLabel || label}</Text>
          <Text style={s.chevron}>{open ? '▴' : '▾'}</Text>
        </View>
      </Pressable>
      {open && (
        <View style={s.ddBox}>
          {options.map((opt) => (
            <Pressable
              key={opt.id || '__none__'}
              style={[s.ddItem, value === opt.id && s.ddItemOn]}
              onPress={() => {
                onSelect(opt.id);
                setOpen(false);
              }}
            >
              <Text style={[s.ddTxt, value === opt.id && s.ddTxtOn]}>{opt.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export const CaregiverProfileEditScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useAppTranslation('caregiver');
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  const scrollProps = useKeyboardScrollIntoView();

  const { user, updateUser } = useAuth();
  const activeUidRef = useRef(user?.id ?? null);
  useEffect(() => {
    activeUidRef.current = user?.id ?? null;
  }, [user?.id]);
  const [profile, setProfile] = useState<CaregiverSelfProfileDTO|null>(null);
  const [readiness, setReadiness] = useState<CaregiverReadinessDTO|null>(null);
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>('AVAILABLE');
  const [directoryConsent, setDirectoryConsent] = useState(false);
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLock=useRef(false);
  const dirtyRef = useRef(false);
  const [loadFailed,setLoadFailed]=useState(false);
  const [photoUri, setPhotoUri] = useState<string|null>(null);

  const sectionOffsets = useRef<Record<'role' | 'languages' | 'city' | 'bio', number>>({
    role: 0,
    languages: 0,
    city: 0,
    bio: 0,
  });

  const [yearsExp,        setYearsExp]        = useState(0);
  const [dementiaExp,     setDementiaExp]     = useState(false);
  const [specs,           setSpecs]           = useState<string[]>([]);
  const [langsSpoken,     setLangsSpoken]     = useState<string[]>([]);
  const [availTypes,      setAvailTypes]      = useState<string[]>([]);
  const [radiusKm,        setRadiusKm]        = useState(10);
  const [transport,       setTransport]       = useState('');
  const [headline,setHeadline]=useState('');
  const [serviceCity,setServiceCity]=useState('');
  const [role,setRole]=useState<string[]>([]);
  const [capabilities,setCapabilities]=useState<string[]>([]);
  const [dementiaYears,setDementiaYears]=useState(0);
  const [aboutMe,         setAboutMe]         = useState('');

  const fetchProfile = useCallback(async (onlyReadiness = false) => {
    const uid = user?.id;
    if (!uid) return;
    if (!onlyReadiness) {
      setLoading(true);setLoadFailed(false);setProfile(null);
    }
    try {
      const result=await marketplace.profile();
      if(activeUidRef.current!==uid)return;
      const p=result.profile;
      setProfile(p);
      setReadiness(result.readiness);
      setDirectoryConsent(Boolean(p.directoryVisibleConsent));
      setAvailabilityStatus((p.availabilityStatus as AvailabilityStatus) || 'AVAILABLE');
      if (!onlyReadiness || !dirtyRef.current) {
        setPhotoUri(null);
        setYearsExp(p.yearsOfExperience);
        setDementiaYears(p.dementiaExperienceYears);
        setDementiaExp(p.hasDementiaTraining);
        setSpecs(normalizeSpecializationIds(p.specializations ?? []));
        setLangsSpoken(p.languagesSpoken ?? []);
        setAvailTypes(normalizeShiftIds(p.availabilityTypes ?? []));
        setRadiusKm(p.serviceRadiusKm);
        setTransport(p.transportationMode ?? '');
        setAboutMe(p.bio??'');
        setHeadline(p.headline??'');
        setServiceCity(p.serviceCity??'');
        setRole(p.professionalRole?[p.professionalRole]:[]);
        setCapabilities(p.careCapabilities??[]);
      }

    } catch (e) {
      if(activeUidRef.current===uid && !onlyReadiness) setLoadFailed(true);
    } finally {
      if(activeUidRef.current===uid && !onlyReadiness) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    dirtyRef.current = false;
    void fetchProfile(false);
  }, [fetchProfile]);

  useFocusEffect(useCallback(() => {
    if (profile) {
      void fetchProfile(true);
    }
  }, [fetchProfile, profile]));

  const toggle = (arr: string[], v: string) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert(t('profileEdit.permissionNeeded')); return; }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing:true, aspect:[1,1], quality:0.7 });
    if (res.canceled) return;
    const uri = res.assets[0].uri;
    setPhotoUri(uri);
  };

  const handleSave = async () => {
    if(saveLock.current||saving||loadFailed||!profile||profile.userId!==user?.id)return;
    saveLock.current=true;
    const saveUid = user?.id;
    setSaving(true);
    try {
      if(dementiaYears>yearsExp)throw new Error(t('profileEdit.dementiaExpError'));
      if(radiusKm<1||radiusKm>200)throw new Error(t('profileEdit.radiusRangeError'));

      let remotePhotoUrl = profile?.photoUrl;
      if (photoUri && photoUri !== profile?.photoUrl) {
        remotePhotoUrl = await uploadProfilePhoto(photoUri);
        if (!saveUid || activeUidRef.current !== saveUid) return;
        await updateMe({ photo_url: remotePhotoUrl });
        if (activeUidRef.current !== saveUid) return;
        updateUser({ photo_url: remotePhotoUrl });
      }
      if (!saveUid || activeUidRef.current !== saveUid) return;

      await updateCaregiverProfile({
        professional_role: role[0]||null,
        headline: headline.trim()||null,
        years_of_experience: yearsExp,
        has_dementia_training: dementiaExp,
        dementia_experience_years: dementiaYears,
        specializations: specs,
        languages_spoken: langsSpoken,
        availability_types: availTypes,
        service_radius_km: radiusKm,
        max_patients: profile.maxPatients,
        bio: aboutMe.trim() || null,
        care_capabilities: capabilities,
        qualifications: profile.qualifications.map(q=>({title:q.title,issuer:q.issuer,year:q.year})),
        service_city: serviceCity.trim()||null,
        transportation_mode: transport || null,
        availability_status: availabilityStatus,
        schedule_timezone: profile.scheduleTimezone,
      });
      dirtyRef.current = false;
      await fetchProfile(true);
      Alert.alert(t('profileEdit.savedTitle'), t('profileEdit.savedBody'));
    } catch (e) {
      Alert.alert(t('profileEdit.saveFailedTitle'), marketplaceError(e));
    } finally { saveLock.current=false;setSaving(false); }
  };

  const scrollToSection = (key: 'role' | 'languages' | 'city' | 'bio') => {
    const y = sectionOffsets.current[key] ?? 0;
    scrollProps.scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  };

  const handleToggleDirectoryVisibility = async (nextConsent: boolean) => {
    if (updatingVisibility || !profile) return;
    const applyChange = async () => {
      setUpdatingVisibility(true);
      try {
        await marketplace.visibility({
          directoryVisibleConsent: nextConsent,
          availabilityStatus,
        });
        await fetchProfile(true);
      } catch (e: any) {
        Alert.alert(t('profileEdit.visibilityNotUpdatedTitle'), marketplaceError(e));
      } finally {
        setUpdatingVisibility(false);
      }
    };
    Alert.alert(
      nextConsent ? t('profileEdit.allowVisibilityTitle') : t('profileEdit.hideVisibilityTitle'),
      nextConsent
        ? t('profileEdit.allowVisibilityBody')
        : t('profileEdit.hideVisibilityBody'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        { text: nextConsent ? t('profileEdit.allowAction') : t('profileEdit.hideAction'), onPress: () => void applyChange() },
      ],
    );
  };

  const handleAvailabilityStatusChange = async (nextStatus: AvailabilityStatus) => {
    if (updatingVisibility || nextStatus === availabilityStatus) return;
    setUpdatingVisibility(true);
    try {
      await marketplace.visibility({ availabilityStatus: nextStatus });
      setAvailabilityStatus(nextStatus);
      await fetchProfile(true);
    } catch (e) {
      Alert.alert(t('profileEdit.availabilityErrorTitle'), marketplaceError(e));
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const photoSrc = photoUri ?? profile?.photoUrl;
  const transportOptions = [
    { id: '', label: t('profileEdit.notSpecified') },
    ...getTranslatedTaxonomyOptions('transportationModes', TRANSPORTATION_MODE_OPTIONS),
  ];

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator color={C.accent} size="large" />
      </View>
    );
  }


  if(loadFailed||!profile)return <SafeAreaView style={s.root}><View style={s.topBar}><Pressable onPress={()=>navigation.goBack()}><Text style={s.backTxt}>{t('common:actions.back')}</Text></Pressable></View><View style={{padding:20,gap:16}}><Text style={s.topTitle}>{t('profileEdit.unavailableTitle')}</Text><Pressable onPress={()=>void fetchProfile()} style={s.saveBtn}><Text style={s.saveTxt}>{t('common:actions.tryAgain')}</Text></Pressable></View></SafeAreaView>;
  return (
    <SafeAreaView edges={['top','left','right']} style={s.root}>
      <KeyboardAwareScreenContainer applyBottomSafeArea>
      <View style={s.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>‹ {t('common:actions.back')}</Text>
        </Pressable>
        <Text style={s.topTitle}>{t('profileEdit.title')}</Text>
        <Pressable onPress={() => void handleSave()} disabled={saving} style={s.saveBtn}>
          {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveTxt}>{t('common:actions.save')}</Text>}
        </Pressable>
      </View>

      <ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {/* Photo */}
        <Pressable onPress={() => void pickPhoto()} style={s.photoWrap} accessibilityRole="button" accessibilityLabel={t('profileEdit.changePhotoLabel')}>
          <AuthorizedAvatarImage
            uri={photoSrc}
            style={s.photo}
            accessibilityLabel={t('profileEdit.profilePhotoA11y')}
            fallback={<View style={s.photoFallback}><Text style={{ fontSize:38 }}>👤</Text></View>}
          />
          <View style={s.photoPlus}><Text style={{ color:'#fff', fontSize:16, fontFamily: F.bold }}>+</Text></View>
        </Pressable>

        <Text style={[s.fLbl,{textAlign:'center',marginBottom:12}]}>{t('profileEdit.changePhotoLabel')}</Text>

        {/* Guided Directory Readiness & Publication Controls */}
        <View style={s.sectionCard}>
          <Text style={s.secTitle}>{t('profileEdit.readinessTitle')}</Text>
          <Text style={s.toggleSub}>
            {t('profileEdit.statusPrefix', {
              status: readiness?.isEligibleForDirectory
                ? t('profileEdit.statusListed')
                : directoryConsent
                  ? t('profileEdit.statusWaiting')
                  : t('profileEdit.statusPrivate'),
            })}
          </Text>
          <Text style={[s.toggleSub, { marginTop: 4 }]}>
            {t('profileEdit.reviewMeta', {
              reviewStatus: profile.publicationReviewStatus,
              availability:
                availabilityStatus === 'AVAILABLE'
                  ? t('profileEdit.availAvailable')
                  : availabilityStatus === 'LIMITED'
                    ? t('profileEdit.availLimited')
                    : t('profileEdit.availPaused'),
              count: readiness?.publishedServicesCount ?? 0,
            })}
          </Text>

          <View style={{ marginTop: 12, gap: 8 }}>
            {[
              {
                key: 'PROFESSIONAL_ROLE',
                label: t('profileEdit.stepRole'),
                done: !readiness?.missingRequirements?.includes('PROFESSIONAL_ROLE'),
                action: () => scrollToSection('role'),
                cta: t('profileEdit.ctaRole'),
              },
              {
                key: 'SERVICE_CITY',
                label: t('profileEdit.stepCity'),
                done: !readiness?.missingRequirements?.includes('SERVICE_CITY'),
                action: () => scrollToSection('city'),
                cta: t('profileEdit.ctaCity'),
              },
              {
                key: 'LANGUAGES_SPOKEN',
                label: t('profileEdit.stepLanguages'),
                done: !readiness?.missingRequirements?.includes('LANGUAGES_SPOKEN'),
                action: () => scrollToSection('languages'),
                cta: t('profileEdit.ctaLanguages'),
              },
              {
                key: 'BIO_MIN_20_CHARS',
                label: t('profileEdit.stepBio', { count: aboutMe.trim().length }),
                done: !readiness?.missingRequirements?.includes('BIO_MIN_20_CHARS'),
                action: () => scrollToSection('bio'),
                cta: t('profileEdit.ctaBio'),
              },
              {
                key: 'DIRECTORY_CONSENT',
                label: t('profileEdit.stepConsent'),
                done: directoryConsent && !readiness?.missingRequirements?.includes('DIRECTORY_CONSENT'),
                action: () => void handleToggleDirectoryVisibility(!directoryConsent),
                cta: directoryConsent ? t('profileEdit.allowedLabel') : t('profileEdit.allowAction'),
              },
              {
                key: 'PUBLISHED_SERVICE',
                label: t('profileEdit.stepService'),
                done: Boolean(readiness?.hasPublishedService),
                action: () => navigation.navigate('CaregiverServicesScreen'),
                cta: t('profileEdit.ctaServices'),
              },
            ].map((item) => (
              <View key={item.key} style={s.checkRow}>
                <Text style={[s.checkIcon, { color: item.done ? '#16A34A' : C.accent }]}>
                  {item.done ? '✓' : '○'}
                </Text>
                <Text style={[s.checkLabel, item.done && { color: C.textSecondary }]}>{item.label}</Text>
                {!item.done ? (
                  <Pressable onPress={item.action} style={s.checkAction}>
                    <Text style={s.checkActionTxt}>{item.cta}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>

          <View style={{ marginTop: 12 }}>
            <ToggleRow
              label={t('profileEdit.allowDirToggle')}
              sub={t('profileEdit.allowDirSub')}
              value={directoryConsent}
              onChange={(v) => void handleToggleDirectoryVisibility(v)}
            />
          </View>

          <Text style={[s.fLbl, { marginTop: 12, marginBottom: 6 }]}>{t('profileEdit.availabilityLabel')}</Text>
          <View style={s.chips}>
            {(['AVAILABLE', 'LIMITED', 'PAUSED'] as AvailabilityStatus[]).map((st) => {
              const active = availabilityStatus === st;
              return (
                <Pressable
                  key={st}
                  onPress={() => void handleAvailabilityStatusChange(st)}
                  style={[s.chip, active && s.chipOn]}
                  disabled={updatingVisibility}
                >
                  <Text style={[s.chipTxt, active && s.chipTxtOn]}>
                    {st === 'AVAILABLE'
                      ? t('profileEdit.availAvailable')
                      : st === 'LIMITED'
                        ? t('profileEdit.availLimited')
                        : t('profileEdit.availPaused')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={s.sectionCard} onLayout={(e) => { sectionOffsets.current.role = e.nativeEvent.layout.y; }}><Text style={s.secTitle}>{t('profileEdit.experienceSection')}</Text>
        <Chips options={getTranslatedTaxonomyOptions('roles', PROFESSIONAL_ROLE_OPTIONS)} selected={role} onToggle={v=>{ dirtyRef.current = true; setRole(old=>old.includes(v)?[]:[v]); }} />
        <Stepper label={t('profileEdit.yearsExp')} value={yearsExp} onChange={(v)=>{ dirtyRef.current = true; setYearsExp(v); }} />
        <Stepper label={t('profileEdit.dementiaYears')} value={dementiaYears} onChange={(v)=>{ dirtyRef.current = true; setDementiaYears(v); }}/>
        <ToggleRow label={t('profileEdit.dementiaTraining')} value={dementiaExp} onChange={(v)=>{ dirtyRef.current = true; setDementiaExp(v); }} />

        </View><View style={s.sectionCard} onLayout={(e) => { sectionOffsets.current.languages = e.nativeEvent.layout.y; }}><Text style={s.secTitle}>{t('profileEdit.specializationsSection')}</Text>
        <Chips options={getTranslatedTaxonomyOptions('specializations', SPECIALIZATION_OPTIONS)} selected={specs} onToggle={v => { dirtyRef.current = true; setSpecs(toggle(specs,v)); }} />

        <Text style={s.secTitle}>{t('profileEdit.capabilitiesSection')}</Text><Chips options={getTranslatedTaxonomyOptions('capabilities', CAPABILITY_OPTIONS)} selected={capabilities} onToggle={v=>{ dirtyRef.current = true; setCapabilities(toggle(capabilities,v)); }}/>
        <Text style={s.secTitle}>{t('profileEdit.languagesSection')}</Text>
        <Chips options={LANGUAGES.map((lang) => ({ id: lang, label: (t as any)(`profileEdit.spokenLangNames.${lang}`) }))} selected={langsSpoken} onToggle={v => { dirtyRef.current = true; setLangsSpoken(toggle(langsSpoken,v)); }} />

        </View><View style={s.sectionCard} onLayout={(e) => { sectionOffsets.current.city = e.nativeEvent.layout.y; }}><Text style={s.secTitle}>{t('profileEdit.availableForSection')}</Text>
        <Chips options={getTranslatedTaxonomyOptions('shifts', SHIFT_OPTIONS)} selected={availTypes} onToggle={v => { dirtyRef.current = true; setAvailTypes(toggle(availTypes,v)); }} />

        <Text style={s.secTitle}>{t('profileEdit.locationTransportSection')}</Text>
        <View style={s.fWrap}><Text style={s.fLbl}>{t('profileEdit.serviceCityLabel')}</Text><TextInput style={s.fInput} value={serviceCity} onChangeText={(v)=>{ dirtyRef.current = true; setServiceCity(v); }} placeholder={t('profileEdit.serviceCityPlaceholder')} placeholderTextColor={C.textMuted}/></View>
        <Stepper label={t('profileEdit.serviceRadiusLabel')} value={radiusKm} onChange={(v)=>{ dirtyRef.current = true; setRadiusKm(v); }} />
        <Dropdown label={t('profileEdit.transportLabel')} value={transport} options={transportOptions} onSelect={(v)=>{ dirtyRef.current = true; setTransport(v); }} />

        </View><View style={s.sectionCard} onLayout={(e) => { sectionOffsets.current.bio = e.nativeEvent.layout.y; }}><Text style={s.secTitle}>{t('profileEdit.headlineSection')}</Text>
        <View style={s.fWrap}><TextInput style={s.fInput} value={headline} onChangeText={(v)=>{ dirtyRef.current = true; setHeadline(v); }} placeholder={t('profileEdit.headlinePlaceholder')} placeholderTextColor={C.textMuted}/></View>
        <Text style={s.secTitle}>{t('profileEdit.aboutMeSection', { count: aboutMe.trim().length })}</Text>
        <View style={[s.fWrap, { minHeight: 90 }]}>
          <TextInput style={[s.fInput, { textAlignVertical:'top', minHeight:70 }]}
            value={aboutMe} onChangeText={(v)=>{ dirtyRef.current = true; setAboutMe(v); }} multiline
            placeholder={t('profileEdit.aboutMePlaceholder')} placeholderTextColor={C.textMuted} />
        </View>

        </View><View style={s.sectionCard}><Text style={s.secTitle}>{t('profileEdit.servicesSection')}</Text><Text style={s.toggleSub}>{t('profileEdit.servicesSub')}</Text><View style={{ flexDirection:'row', gap: 10, marginTop: 10 }}><Pressable style={[s.saveBtn, { flex: 1, alignItems:'center' }]} onPress={()=>navigation.navigate('CaregiverServicesScreen')}><Text style={s.saveTxt}>{t('profileEdit.myServicesBtn')}</Text></Pressable><Pressable style={[s.saveBtn, { flex: 1, alignItems:'center', backgroundColor: C.accent }]} onPress={()=>navigation.navigate('CaregiverAvailabilityScreen')}><Text style={s.saveTxt}>{t('profileEdit.weeklyHoursBtn')}</Text></Pressable></View></View><View style={{ height: 24 }} />
      </ScrollView>
      </KeyboardAwareScreenContainer>
    </SafeAreaView>
  );
};

const makeStyles = (C:ScreenColors) => StyleSheet.create({
  root:  { flex:1, backgroundColor: C.bg },
  topBar:{ flexDirection:'row', alignItems:'center', paddingHorizontal:16, paddingTop:12, paddingBottom:12, backgroundColor: C.surface, borderBottomWidth:1, borderBottomColor: C.border },
  backBtn:{ paddingRight:12, paddingVertical:4 },
  backTxt:{ fontFamily: F.regular, fontSize:16, color: C.accent },
  topTitle:{ flex:1, fontFamily: F.bold, fontSize:17, color: C.textPrimary, textAlign:'center' },
  saveBtn: { paddingLeft:12, paddingVertical:12, paddingHorizontal:16, backgroundColor: C.primary, borderRadius:10 },
  saveTxt: { fontFamily: F.bold, fontSize:14, color:'#fff' },
  scroll: { paddingHorizontal:20, paddingTop:20, paddingBottom:60 },
  photoWrap:   { alignSelf:'center', marginBottom:24, position:'relative' },
  photo:       { width:88, height:88, borderRadius:44 },
  photoFallback:{ width:88, height:88, borderRadius:44, backgroundColor: C.border, alignItems:'center', justifyContent:'center' },
  photoPlus:   { position:'absolute', bottom:0, right:0, width:26, height:26, borderRadius:13, backgroundColor: C.primary, alignItems:'center', justifyContent:'center', borderWidth:2, borderColor: C.surface },
  sectionCard:{backgroundColor:C.surface,borderColor:C.border,borderWidth:1,borderRadius:20,padding:16,marginBottom:14},
  secTitle:{ fontFamily: F.bold, fontSize:17, color: C.textPrimary, marginTop:6, marginBottom:12 },
  fWrap:  { borderWidth:1.5, borderColor: C.border, borderRadius:14, paddingHorizontal:14, paddingTop:8, paddingBottom:8, marginBottom:12, minHeight:52, justifyContent:'center' },
  fLbl:   { fontFamily: F.regular, fontSize:11, color: C.accent, marginBottom:2 },
  fInput: { fontFamily: F.regular, fontSize:15, color: C.textPrimary, padding:0, minHeight:28 },
  fRow:   { flexDirection:'row', alignItems:'center' },
  chevron:{ fontSize:13, color: C.textSecondary, marginLeft:6 },
  ddBox:  { borderWidth:1.5, borderColor: C.border, borderRadius:14, backgroundColor: C.surface, paddingVertical:4, marginTop:-10, marginBottom:12, zIndex:100 },
  ddItem: { paddingVertical:11, paddingHorizontal:16 },
  ddItemOn:{ backgroundColor: C.primaryLight },
  ddTxt:  { fontFamily: F.regular, fontSize:15, color: C.textPrimary },
  ddTxtOn:{ fontFamily: F.bold, color: C.accent },
  chips:  { flexDirection:'row', flexWrap:'wrap', gap:8, marginBottom:4 },
  chip:   { paddingHorizontal:14, paddingVertical:8, borderRadius:20, borderWidth:1.5, borderColor: C.border, backgroundColor: C.surface },
  chipOn: { backgroundColor: C.primary, borderColor: C.primary },
  chipTxt:{ fontFamily: F.regular, fontSize:13, color: C.textSecondary },
  chipTxtOn:{ color:'#fff' },
  toggleRow:{ flexDirection:'row', alignItems:'center', paddingVertical:12, borderBottomWidth:1, borderBottomColor: C.border + '40' },
  toggleLbl:{ fontFamily: F.semiBold, fontSize:14, color: C.textPrimary },
  toggleSub:{ fontFamily: F.regular, fontSize:12, color: C.textSecondary, marginTop:2 },
  stepperRow:{ flexDirection:'row', alignItems:'center', paddingVertical:10, borderBottomWidth:1, borderBottomColor: C.border + '40', marginBottom:2 },
  stepperLbl:{ flex:1, fontFamily: F.regular, fontSize:14, color: C.textPrimary },
  stepperCtrl:{ flexDirection:'row', alignItems:'center', gap:12 },
  stepperBtn: { width:44, height:44, borderRadius:14, backgroundColor: C.primaryLight ?? '#D1FAE5', alignItems:'center', justifyContent:'center' },
  stepperBtnT:{ fontFamily: F.bold, fontSize:18, color: C.accent, lineHeight:22 },
  stepperVal: { fontFamily: F.bold, fontSize:16, color: C.textPrimary, minWidth:28, textAlign:'center' },
  checkRow:   { flexDirection:'row', alignItems:'center', gap: 8, paddingVertical: 4 },
  checkIcon:  { fontFamily: F.bold, fontSize: 15, width: 18, textAlign: 'center' },
  checkLabel: { flex: 1, fontFamily: F.regular, fontSize: 13, color: C.textPrimary },
  checkAction:{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: C.primaryLight },
  checkActionTxt:{ fontFamily: F.semiBold, fontSize: 12, color: C.accent },
});
