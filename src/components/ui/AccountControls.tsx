import React,{useEffect,useRef,useState} from 'react';
import {Alert,Pressable,Switch,View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {getAuth} from '@react-native-firebase/auth';
import {useAuth} from '../../context/AuthContext';
import {uploadProfilePhoto,updateMe} from '../../services/userService';
import {loadSyncedMemberLocationConsent,syncMemberLocationSharingConsent} from '../../utils/geofenceUtils';
import {useThemePreference} from '../../theme/ThemeContext';
import type {RolePalette} from '../../theme/rolePalette';
import {RAvatar,RButton,RCard,RRow,RText} from './RoleUI';
import {useAppTranslation} from '../../i18n';
import {getAppLocaleOption} from '../../i18n/config';
import LanguagePickerModal from './LanguagePickerModal';
export function AccountPhoto({p}:{p:RolePalette}){
 const {user,updateUser,refreshUser}=useAuth();const {t}=useAppTranslation(['common','errors']);const [busy,setBusy]=useState(false);const lock=useRef(false);
 const change=async()=>{if(lock.current||!user?.id)return;const uid=getAuth().currentUser?.uid;if(!uid)return;const stillCurrent=()=>getAuth().currentUser?.uid===uid;lock.current=true;setBusy(true);try{const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();if(permission.status!=='granted'){Alert.alert(t('common:account.photoAccess'),t('common:account.photoAccessMsg'));return;}const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:ImagePicker.MediaTypeOptions.Images,allowsEditing:true,aspect:[1,1],quality:0.7});if(result.canceled||!stillCurrent())return;const uri=result.assets[0]?.uri;if(!uri)return;const url=await uploadProfilePhoto(uri);if(!stillCurrent())return;await updateMe({photo_url:url});if(!stillCurrent())return;updateUser({photo_url:url});await refreshUser();if(stillCurrent())Alert.alert(t('common:account.photoUpdated'),t('common:account.photoUpdatedMsg'));}catch{if(stillCurrent())Alert.alert(t('errors:GENERIC'));}finally{lock.current=false;setBusy(false);}};
 return <RCard p={p}><View className="flex-row items-center gap-3"><RAvatar p={p} name={user?.name||t('common:tabs.profile')} uri={user?.photo_url} size={68}/><View className="flex-1"><RText p={p} size={19} bold>{user?.name||t('common:tabs.profile')}</RText><RText p={p} muted>{user?.phone||''}</RText></View></View><RButton p={p} secondary icon="camera-outline" label={busy?t('common:saving'):t('common:account.changePhoto')} busy={busy} onPress={()=>void change()}/></RCard>;
}
export function MemberLocationSharingControl({p}:{p:RolePalette}){
 const {user}=useAuth();const {t}=useAppTranslation(['common','safety','errors']);
 const [enabled,setEnabled]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const uid=user?.id??null;
 useEffect(()=>{let mounted=true;if(!uid){setEnabled(false);setLoading(false);return;}setLoading(true);void loadSyncedMemberLocationConsent(uid).then(val=>{if(mounted)setEnabled(val);}).finally(()=>{if(mounted)setLoading(false);});return()=>{mounted=false;};},[uid]);
 const toggle=async(next:boolean)=>{if(!uid||saving)return;const prev=enabled;setEnabled(next);setSaving(true);try{const confirmed=await syncMemberLocationSharingConsent(next,uid);setEnabled(confirmed);}catch{setEnabled(prev);Alert.alert(t('errors:GENERIC'));}finally{setSaving(false);}};
 if(user?.role!=='CAREGIVER'&&user?.role!=='FAMILY')return null;
 return <RCard p={p}><View className="flex-row items-center justify-between gap-3"><View className="flex-1 gap-1"><RText p={p} bold>{t('common:account.shareLocationTitle')}</RText><RText p={p} size={13} muted>{enabled?t('safety:locationConsent.enabledLabel'):t('safety:locationConsent.disabledLabel')}</RText></View><Switch accessibilityLabel={t('common:account.shareLocationTitle')} value={enabled} disabled={loading||saving} onValueChange={v=>void toggle(v)} trackColor={{false:p.border,true:p.accent}} thumbColor="#FFFFFF"/></View></RCard>;
}
export function AppearanceControl({p}:{p:RolePalette}){const {modePreference,setModePreference}=useThemePreference();const {t}=useAppTranslation('common');return <RCard p={p}><RText p={p} bold>{t('appearance.label')}</RText><View className="flex-row gap-2">{(['system','light','dark'] as const).map(m=><Pressable key={m} accessibilityRole="radio" accessibilityState={{checked:modePreference===m}} onPress={()=>setModePreference(m)} className="flex-1 min-h-[48px] items-center justify-center rounded-xl border" style={{borderColor:modePreference===m?p.accent:p.border,backgroundColor:modePreference===m?p.soft:p.surface}}><RText p={p} size={14} bold={modePreference===m}>{t(`appearance.${m}`)}</RText></Pressable>)}</View></RCard>;}
export function AppLanguageControl({p}:{p:RolePalette}){const {appLocale,changeAppLocale}=useAuth();const {t}=useAppTranslation('common');const [open,setOpen]=useState(false);const opt=getAppLocaleOption(appLocale);return <><RCard p={p}><RRow p={p} icon="language-outline" title={t('language.appLanguage')} detail={`${opt.nativeLabel} · ${t('language.appLanguageSubtitle')}`} onPress={()=>setOpen(true)}/></RCard><LanguagePickerModal visible={open} currentLocale={appLocale} onSelect={(loc)=>void changeAppLocale(loc)} onClose={()=>setOpen(false)}/></>;}
export function SignOutControl({p}:{p:RolePalette}){const {logout}=useAuth();const {t}=useAppTranslation('common');return <RButton p={p} danger icon="log-out-outline" label={t('actions.signOut')} onPress={()=>Alert.alert(t('account.signOutConfirmTitle'),t('account.signOutConfirmMsg'),[{text:t('actions.cancel'),style:'cancel'},{text:t('actions.signOut'),style:'destructive',onPress:()=>void logout()}])}/>;}
