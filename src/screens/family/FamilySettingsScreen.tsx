import {AccountPhoto,AppearanceControl,SignOutControl} from '../../components/ui/AccountControls';
import {useRolePalette} from '../../theme/rolePalette';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,Pressable,TextInput,View} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {useFamilyContext} from '../../context/FamilyContext';
import {useAuth} from '../../context/AuthContext';
import {getFamilyProfile,updateFamilyProfile,type FamilyProfile} from '../../services/familyService';
import {leaveCareCircle} from '../../services/careCircleService';
import type {FamilyStackParams} from '../../types/navigation.types';
import {F} from '../../theme/fonts';
import {FamilyPage,FamilyCard,FT,FamilyButton,FamilyRow,FamilySection,FamilyLoading,FamilyNotice,useFamilyPalette,useFamilyRead} from '../../components/family/FamilyUI';

type Props=NativeStackScreenProps<FamilyStackParams,'FamilySettingsScreen'>;
const RELATIONS=['Spouse','Parent','Daughter','Son','Sibling','Grandchild','Friend','Other'];
export const FamilySettingsScreen:React.FC<Props>=({navigation})=>{
 const {user}=useAuth();const {activeCircle,isOwner,reloadFamilyData}=useFamilyContext();const p=useFamilyPalette();const rp=useRolePalette('FAMILY');
 const read=useCallback(async()=>{const r=await getFamilyProfile();const data=r.data?.data?.profile;if(!data||typeof data!=='object')throw new Error('Invalid profile response');return data;},[]);
 const result=useFamilyRead(user?.id??null,read);const [profile,setProfile]=useState<FamilyProfile|null>(null);const [relation,setRelation]=useState('');const [whatsapp,setWhatsapp]=useState('');const [showRelations,setShowRelations]=useState(false);const [saving,setSaving]=useState(false);const [dirty,setDirty]=useState(false);const locked=useRef(false);const draftOwner=useRef<string|null>(null);
 useEffect(()=>{if(draftOwner.current!==user?.id){draftOwner.current=user?.id??null;setProfile(null);setRelation('');setWhatsapp('');setDirty(false);}},[user?.id]);
 useEffect(()=>{if(result.data&&!dirty){setProfile(result.data);setRelation(result.data.relation_label??'');setWhatsapp(result.data.whatsapp_number??'');}},[result.data]);
 const save=async()=>{if(!profile||locked.current||!dirty)return;locked.current=true;setSaving(true);try{const r=await updateFamilyProfile({relation_label:relation||undefined,whatsapp_number:whatsapp.trim()||null});if(r.data?.data?.profile)setProfile(r.data.data.profile);setDirty(false);result.retry();await reloadFamilyData();Alert.alert('Saved','Your profile has been updated.');}catch{Alert.alert('Could not save','Some changes may already have been applied. Refresh and try again.');}finally{locked.current=false;setSaving(false);}};
 const leave=()=>{if(!activeCircle||isOwner)return;const circleId=activeCircle.id;Alert.alert('Leave Care Circle?',`Leaving ${activeCircle.name} removes your access to its care information.`,[{text:'Cancel',style:'cancel'},{text:'Leave',style:'destructive',onPress:async()=>{try{await leaveCareCircle(circleId);await reloadFamilyData();navigation.goBack();}catch{Alert.alert('Could not leave','Try again.');}}}]);};
 const validProfile=profile&&profile.user_id===user?.id?profile:null;
 return <FamilyPage title="Settings" standalone back={()=>navigation.goBack()}>
 <AccountPhoto p={rp}/>
 <SignOutControl p={rp}/>
 {result.loading&&!validProfile?<FamilyLoading/>:result.error&&!validProfile?<FamilyNotice title="Profile unavailable" error retry={result.retry}/>:validProfile?<>
 <FamilySection title="Personal information"/><FamilyCard><FT kind="medium">Relationship</FT><Pressable accessibilityRole="button" accessibilityState={{expanded:showRelations}} disabled={saving} onPress={()=>setShowRelations(v=>!v)} style={{borderWidth:1,borderColor:p.border,borderRadius:12,minHeight:50,padding:13,justifyContent:'center'}}><FT color={relation?p.ink:p.muted}>{relation||'Select relationship'}</FT></Pressable>{showRelations?<View style={{gap:8}}>{RELATIONS.map(r=><Pressable key={r} accessibilityRole="radio" accessibilityState={{selected:r===relation}} disabled={saving} onPress={()=>{setRelation(r);setDirty(true);setShowRelations(false);}} style={{minHeight:44,padding:12,borderRadius:10,backgroundColor:r===relation?p.soft:p.bg}}><FT color={r===relation?p.accent:p.ink}>{r}</FT></Pressable>)}</View>:null}<FT kind="medium">WhatsApp number (optional)</FT><TextInput accessibilityLabel="WhatsApp number" value={whatsapp} editable={!saving} onChangeText={v=>{setWhatsapp(v);setDirty(true);}} keyboardType="phone-pad" placeholder="Phone number" placeholderTextColor={p.muted} style={{fontFamily:F.regular,fontSize:15,color:p.ink,borderWidth:1,borderColor:p.border,borderRadius:12,padding:13,minHeight:50}}/><FamilyButton label="Save profile" busy={saving} disabled={!dirty} onPress={()=>void save()}/></FamilyCard>
 </>:<FamilyNotice title="Profile not currently available" retry={result.retry}/>}
 <AppearanceControl p={rp}/>
 <FamilySection title="Preferences"/><FamilyCard><FamilyRow icon="notifications-outline" title="Notification preferences" subtitle="Manage alerts and updates" onPress={()=>navigation.navigate('NotificationSettingsScreen')}/></FamilyCard>
 <FamilySection title="Care Circle"/><FamilyCard>{activeCircle?<><FamilyRow icon="people-outline" title={activeCircle.name} subtitle={isOwner?'Owner':'Member'} onPress={()=>navigation.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/>{!isOwner?<FamilyButton label="Leave Care Circle" danger onPress={leave}/>:<FT color={p.muted} size={12}>Transfer ownership or close the Circle through Circle management before leaving.</FT>}</>:<><FamilyButton label="Create a Care Circle" onPress={()=>navigation.navigate('CreateCareCircleScreen')}/><FamilyButton label="Join with a code" secondary onPress={()=>navigation.navigate('JoinCareCircleScreen')}/></>}</FamilyCard>
 </FamilyPage>;
};
