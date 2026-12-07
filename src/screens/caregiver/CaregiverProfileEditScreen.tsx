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
// Navigation types migrated to src/types/navigation.types.ts
import type { CaregiverStackParams } from '../../types/navigation.types';
// useUserProfile removed — use useAuth() from src/context/AuthContext instead
import { useAuth } from '../../context/AuthContext';
import { updateCaregiverProfile, updateMe, uploadProfilePhoto } from '../../services/userService';
import { SHIFT_OPTIONS } from '../../types/care.types';
import {
  SPECIALIZATION_OPTIONS,
  normalizeShiftIds,
  normalizeSpecializationIds,
  type TaxonomyOption,
} from '../../constants/careTaxonomy';
import { useScreenColors, type ScreenColors } from '../../theme/useScreenColors';
import { AuthorizedAvatarImage } from '../../components/shared/AuthorizedAvatarImage';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { F } from '../../theme/fonts';
import { marketplace, marketplaceError } from '../../services/marketplaceService';
import type { CaregiverSelfProfileDTO } from '../../types/marketplace.types';
import { TRANSPORTATION_MODE_OPTIONS, PROFESSIONAL_ROLE_OPTIONS } from '../../constants/careTaxonomy';
import { CAPABILITY_OPTIONS } from '../../types/care.types';

type Props = NativeStackScreenProps<CaregiverStackParams, 'CaregiverProfileEditScreen'>;

const LANGUAGES       = ['English','Hindi','Kannada','Tamil','Telugu','Malayalam','Bengali'];
const TRANSPORT = ['Not specified',...TRANSPORTATION_MODE_OPTIONS.map(o=>o.label)];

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

function Dropdown({ label, value, options, onSelect }: { label:string; value:string; options:string[]; onSelect:(v:string)=>void }) {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginBottom:14 }}>
      <Pressable style={s.fWrap} onPress={() => setOpen(p => !p)}>
        {value ? <Text style={s.fLbl}>{label}</Text> : null}
        <View style={s.fRow}>
          <Text style={[s.fInput, !value && { color: C.textMuted }]}>{value || label}</Text>
          <Text style={s.chevron}>{open ? '▴' : '▾'}</Text>
        </View>
      </Pressable>
      {open && (
        <View style={s.ddBox}>
          {options.map(opt => (
            <Pressable key={opt} style={[s.ddItem, value===opt && s.ddItemOn]}
              onPress={() => { onSelect(opt); setOpen(false); }}>
              <Text style={[s.ddTxt, value===opt && s.ddTxtOn]}>{opt}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export const CaregiverProfileEditScreen: React.FC<Props> = ({ navigation }) => {
  const C = useScreenColors('CAREGIVER');
  const s = makeStyles(C);
  const scrollProps = useKeyboardScrollIntoView();

  const { user, updateUser } = useAuth();
  const activeUidRef = useRef(user?.id ?? null);
  useEffect(() => {
    activeUidRef.current = user?.id ?? null;
  }, [user?.id]);
  const [profile, setProfile] = useState<CaregiverSelfProfileDTO|null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const saveLock=useRef(false);
  const [loadFailed,setLoadFailed]=useState(false);
  const [photoUri, setPhotoUri] = useState<string|null>(null);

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

  const fetchProfile = useCallback(async () => {
    const uid = user?.id;
    if (!uid) return;
    setLoading(true);setLoadFailed(false);setProfile(null);
    try {
      const result=await marketplace.profile();
      if(activeUidRef.current!==uid)return;
      const p=result.profile;
      setProfile(p);
      setPhotoUri(null);
      setYearsExp(p.yearsOfExperience);
      setDementiaYears(p.dementiaExperienceYears);
      setDementiaExp(p.hasDementiaTraining);
      setSpecs(normalizeSpecializationIds(p.specializations ?? []));
      setLangsSpoken(p.languagesSpoken ?? []);
      setAvailTypes(normalizeShiftIds(p.availabilityTypes ?? []));
      setRadiusKm(p.serviceRadiusKm);
      setTransport(TRANSPORTATION_MODE_OPTIONS.find(o=>o.id===p.transportationMode)?.label??'Not specified');
      setAboutMe(p.bio??'');
      setHeadline(p.headline??'');
      setServiceCity(p.serviceCity??'');
      setRole(p.professionalRole?[p.professionalRole]:[]);
      setCapabilities(p.careCapabilities??[]);

    } catch (e) {
      if(activeUidRef.current===uid) setLoadFailed(true);
    } finally {
      if(activeUidRef.current===uid) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const toggle = (arr: string[], v: string) => arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];

  const pickPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permission needed'); return; }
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
      if(dementiaYears>yearsExp)throw new Error('Dementia experience cannot exceed total experience.');
      if(radiusKm<1||radiusKm>200)throw new Error('Service radius must be between 1 and 200 km.');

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
        transportation_mode: TRANSPORTATION_MODE_OPTIONS.find(o=>o.label===transport)?.id??null,
        availability_status: profile.availabilityStatus,
        schedule_timezone: profile.scheduleTimezone,
      });
      if(activeUidRef.current===saveUid)navigation.goBack();
    } catch (e) {
      Alert.alert('Save failed', marketplaceError(e));
    } finally { saveLock.current=false;setSaving(false); }
  };

  const photoSrc = photoUri ?? profile?.photoUrl;

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.bg }}>
        <ActivityIndicator color={C.accent} size="large" />
      </View>
    );
  }


  if(loadFailed||!profile)return <SafeAreaView style={s.root}><View style={s.topBar}><Pressable onPress={()=>navigation.goBack()}><Text style={s.backTxt}>Back</Text></Pressable></View><View style={{padding:20,gap:16}}><Text style={s.topTitle}>Profile unavailable</Text><Pressable onPress={()=>void fetchProfile()} style={s.saveBtn}><Text style={s.saveTxt}>Try again</Text></Pressable></View></SafeAreaView>;
  return (
    <SafeAreaView edges={['top','left','right']} style={s.root}>
      <KeyboardAwareScreenContainer applyBottomSafeArea>
      <View style={s.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>‹ Back</Text>
        </Pressable>
        <Text style={s.topTitle}>Edit profile</Text>
        <Pressable onPress={() => void handleSave()} disabled={saving} style={s.saveBtn}>
          {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveTxt}>Save</Text>}
        </Pressable>
      </View>

      <ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {/* Photo */}
        <Pressable onPress={() => void pickPhoto()} style={s.photoWrap} accessibilityRole="button" accessibilityLabel="Change profile photo">
          <AuthorizedAvatarImage
            uri={photoSrc}
            style={s.photo}
            accessibilityLabel="Caregiver profile photo"
            fallback={<View style={s.photoFallback}><Text style={{ fontSize:38 }}>👤</Text></View>}
          />
          <View style={s.photoPlus}><Text style={{ color:'#fff', fontSize:16, fontFamily: F.bold }}>+</Text></View>
        </Pressable>

        <Text style={[s.fLbl,{textAlign:'center',marginBottom:12}]}>Change profile photo</Text>
        <View style={s.sectionCard}><Text style={s.secTitle}>Experience</Text>
        <Chips options={PROFESSIONAL_ROLE_OPTIONS} selected={role} onToggle={v=>setRole(old=>old.includes(v)?[]:[v])} />
        <Stepper label="Years of Experience" value={yearsExp} onChange={setYearsExp} />
        <Stepper label="Years of dementia care" value={dementiaYears} onChange={setDementiaYears}/>
        <ToggleRow label="Dementia care training" value={dementiaExp} onChange={setDementiaExp} />

        </View><View style={s.sectionCard}><Text style={s.secTitle}>Specializations</Text>
        <Chips options={SPECIALIZATION_OPTIONS} selected={specs} onToggle={v => setSpecs(toggle(specs,v))} />

        <Text style={s.secTitle}>Care capabilities</Text><Chips options={CAPABILITY_OPTIONS} selected={capabilities} onToggle={v=>setCapabilities(toggle(capabilities,v))}/>
        <Text style={s.secTitle}>Languages Spoken</Text>
        <Chips options={LANGUAGES} selected={langsSpoken} onToggle={v => setLangsSpoken(toggle(langsSpoken,v))} />

        </View><View style={s.sectionCard}><Text style={s.secTitle}>Available For</Text>
        <Chips options={SHIFT_OPTIONS.map((o) => ({ id: o.id, label: o.label }))} selected={availTypes} onToggle={v => setAvailTypes(toggle(availTypes,v))} />

        <Text style={s.secTitle}>Location & Transport</Text>
        <View style={s.fWrap}><Text style={s.fLbl}>Service city</Text><TextInput style={s.fInput} value={serviceCity} onChangeText={setServiceCity} placeholder="City" placeholderTextColor={C.textMuted}/></View>
        <Stepper label="Service Radius (km)" value={radiusKm} onChange={setRadiusKm} />
        <Dropdown label="Transportation Mode" value={transport} options={TRANSPORT} onSelect={setTransport} />

        </View><View style={s.sectionCard}><Text style={s.secTitle}>Professional headline</Text>
        <View style={s.fWrap}><TextInput style={s.fInput} value={headline} onChangeText={setHeadline} placeholder="Short professional headline" placeholderTextColor={C.textMuted}/></View>
        <Text style={s.secTitle}>About Me</Text>
        <View style={[s.fWrap, { minHeight: 90 }]}>
          <TextInput style={[s.fInput, { textAlignVertical:'top', minHeight:70 }]}
            value={aboutMe} onChangeText={setAboutMe} multiline
            placeholder="Introduce yourself to patients…" placeholderTextColor={C.textMuted} />
        </View>

        </View><View style={s.sectionCard}><Text style={s.secTitle}>Services and visibility</Text><Text style={s.toggleSub}>Set your prices and publish services separately. Editing this profile does not grant visibility consent.</Text><Pressable style={s.saveBtn} onPress={()=>navigation.navigate('CaregiverServicesScreen')}><Text style={s.saveTxt}>My services</Text></Pressable></View><View style={{ height: 24 }} />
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
});
