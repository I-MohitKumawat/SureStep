import React, { useEffect, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../hooks/useAuth';
import { updateMe } from '../../services/userService';
import { CORE_SUPPORTED_LANGUAGES, resolveLanguageCode } from '../../constants/languages';
import type { PatientStackParams } from '../../types/navigation.types';
import { SettingsPage, SettingsCard, SettingsChoice, SettingsButton, SettingsNotice } from '../../components/patient/settings/PatientSettingsUI';
type Props=NativeStackScreenProps<PatientStackParams,'PatientLanguageScreen'>;
export const PatientLanguageScreen: React.FC<Props> = ({navigation})=>{
 const {user,updateUser,refreshUser}=useAuth();const current=resolveLanguageCode(user?.preferred_language||(user as any)?.language);const [selected,setSelected]=useState<string|null>(null);const [saving,setSaving]=useState(false);const [error,setError]=useState<string|null>(null);
 useEffect(()=>{setSelected(null);setError(null);},[user?.id,current]);
 const save=async()=>{if(!selected||selected===current||saving)return;setSaving(true);setError(null);try{const code=resolveLanguageCode(selected);await updateMe({preferred_language:code});updateUser({preferred_language:code});await refreshUser();navigation.goBack();}catch{setError('Your language preference could not be saved. Please try again.');}finally{setSaving(false);}};
 return <SettingsPage title="Language" subtitle="Choose your preferred language." patientId={user?.id||null} onBack={()=>navigation.goBack()} footer={<SettingsButton label="Save preference" busy={saving} disabled={!selected||selected===current} onPress={()=>void save()}/>}><SettingsCard>{CORE_SUPPORTED_LANGUAGES.map(lang=><SettingsChoice key={lang.code} label={lang.nativeName} detail={`${lang.name}${lang.code===current?' · Current preference':''}`} selected={(selected??current)===lang.code} disabled={saving} onPress={()=>{setSelected(lang.code);setError(null);}}/>)}</SettingsCard>{error&&<SettingsNotice error message={error}/>}<SettingsNotice message="This saves your language preference. Some screens may still appear in English."/></SettingsPage>;
};
