import React,{useRef,useState} from 'react';
import {Alert,Pressable,View} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {getAuth} from '@react-native-firebase/auth';
import {useAuth} from '../../context/AuthContext';
import {uploadProfilePhoto,updateMe} from '../../services/userService';
import {useThemePreference} from '../../theme/ThemeContext';
import type {RolePalette} from '../../theme/rolePalette';
import {RAvatar,RButton,RCard,RText} from './RoleUI';
export function AccountPhoto({p}:{p:RolePalette}){
 const {user,updateUser,refreshUser}=useAuth();const [busy,setBusy]=useState(false);const lock=useRef(false);
 const change=async()=>{if(lock.current||!user?.id)return;const uid=getAuth().currentUser?.uid;if(!uid)return;const stillCurrent=()=>getAuth().currentUser?.uid===uid;lock.current=true;setBusy(true);try{const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();if(permission.status!=='granted'){Alert.alert('Photo access','Allow access to select a profile photo.');return;}const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:ImagePicker.MediaTypeOptions.Images,allowsEditing:true,aspect:[1,1],quality:0.7});if(result.canceled||!stillCurrent())return;const uri=result.assets[0]?.uri;if(!uri)return;const url=await uploadProfilePhoto(uri);if(!stillCurrent())return;await updateMe({photo_url:url});if(!stillCurrent())return;updateUser({photo_url:url});await refreshUser();if(stillCurrent())Alert.alert('Photo updated');}catch{if(stillCurrent())Alert.alert('Could not update photo','Please try again.');}finally{lock.current=false;setBusy(false);}};
 return <RCard p={p}><View className="flex-row items-center gap-3"><RAvatar p={p} name={user?.name||'Your profile'} uri={user?.photo_url} size={68}/><View className="flex-1"><RText p={p} size={19} bold>{user?.name||'Your profile'}</RText><RText p={p} muted>{user?.phone||''}</RText></View></View><RButton p={p} secondary icon="camera-outline" label={busy?'Updating photo…':'Change profile photo'} busy={busy} onPress={()=>void change()}/></RCard>;
}
export function AppearanceControl({p}:{p:RolePalette}){const {modePreference,setModePreference}=useThemePreference();return <RCard p={p}><RText p={p} bold>Appearance</RText><View className="flex-row gap-2">{(['system','light','dark'] as const).map(m=><Pressable key={m} accessibilityRole="radio" accessibilityState={{checked:modePreference===m}} onPress={()=>setModePreference(m)} className="flex-1 min-h-[48px] items-center justify-center rounded-xl border" style={{borderColor:modePreference===m?p.accent:p.border,backgroundColor:modePreference===m?p.soft:p.surface}}><RText p={p} size={14} bold={modePreference===m}>{m[0].toUpperCase()+m.slice(1)}</RText></Pressable>)}</View></RCard>;}
export function SignOutControl({p}:{p:RolePalette}){const {logout}=useAuth();return <RButton p={p} danger icon="log-out-outline" label="Sign out" onPress={()=>Alert.alert('Sign out?','You can sign in again with your phone number.',[{text:'Cancel',style:'cancel'},{text:'Sign out',style:'destructive',onPress:()=>void logout()}])}/>;}
