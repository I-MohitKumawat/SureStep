import {AccountPhoto,AppLanguageControl,AppearanceControl,MemberLocationSharingControl,SignOutControl} from '../../components/ui/AccountControls';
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
import {useAppTranslation} from '../../i18n';

type Props=NativeStackScreenProps<FamilyStackParams,'FamilySettingsScreen'>;
const RELATIONS=['Spouse','Parent','Daughter','Son','Sibling','Grandchild','Friend','Other'];
export const FamilySettingsScreen:React.FC<Props>=({navigation})=>{
 const {user}=useAuth();const {activeCircle,isOwner,reloadFamilyData}=useFamilyContext();const p=useFamilyPalette();const rp=useRolePalette('FAMILY');
 const {t}=useAppTranslation(['family','common','careCircle','errors']);
 const read=useCallback(async()=>{const r=await getFamilyProfile();const data=r.data?.data?.profile;if(!data||typeof data!=='object')throw new Error('Invalid profile response');return data;},[]);
 const result=useFamilyRead(user?.id??null,read);const [profile,setProfile]=useState<FamilyProfile|null>(null);const [relation,setRelation]=useState('');const [whatsapp,setWhatsapp]=useState('');const [showRelations,setShowRelations]=useState(false);const [saving,setSaving]=useState(false);const [dirty,setDirty]=useState(false);const locked=useRef(false);const draftOwner=useRef<string|null>(null);
 useEffect(()=>{if(draftOwner.current!==user?.id){draftOwner.current=user?.id??null;setProfile(null);setRelation('');setWhatsapp('');setDirty(false);}},[user?.id]);
 useEffect(()=>{if(result.data&&!dirty){setProfile(result.data);setRelation(result.data.relation_label??'');setWhatsapp(result.data.whatsapp_number??'');}},[result.data]);
 const save=async()=>{if(!profile||locked.current||!dirty)return;locked.current=true;setSaving(true);try{const r=await updateFamilyProfile({relation_label:relation||undefined,whatsapp_number:whatsapp.trim()||null});if(r.data?.data?.profile)setProfile(r.data.data.profile);setDirty(false);result.retry();await reloadFamilyData();Alert.alert(t('family:settings.saveSuccess'));}catch{Alert.alert(t('errors:GENERIC'));}finally{locked.current=false;setSaving(false);}};
 const leave=()=>{if(!activeCircle||isOwner)return;const circleId=activeCircle.id;Alert.alert(t('careCircle:manage.leaveConfirmTitle'),t('careCircle:manage.leaveConfirmBody'),[{text:t('common:actions.cancel'),style:'cancel'},{text:t('careCircle:manage.leaveCircle'),style:'destructive',onPress:async()=>{try{await leaveCareCircle(circleId);await reloadFamilyData();navigation.goBack();}catch{Alert.alert(t('errors:GENERIC'));}}}]);};
 const validProfile=profile&&profile.user_id===user?.id?profile:null;
 return <FamilyPage title={t('family:settings.title')} subtitle={t('family:settings.subtitle')} standalone back={()=>navigation.goBack()}>
 <AccountPhoto p={rp}/>
 <SignOutControl p={rp}/>
 {result.loading&&!validProfile?<FamilyLoading/>:result.error&&!validProfile?<FamilyNotice title={t('errors:NOT_FOUND')} error retry={result.retry}/>:validProfile?<>
 <FamilySection title={t('onboarding:caregiver.aboutTitle', { defaultValue: t('family:settings.title') })}/><FamilyCard><FT kind="medium">{t('family:settings.relationshipLabel')}</FT><Pressable accessibilityRole="button" accessibilityState={{expanded:showRelations}} disabled={saving} onPress={()=>setShowRelations(v=>!v)} style={{borderWidth:1,borderColor:p.border,borderRadius:12,minHeight:50,padding:13,justifyContent:'center'}}><FT color={relation?p.ink:p.muted}>{relation||t('family:settings.relationshipLabel')}</FT></Pressable>{showRelations?<View style={{gap:8}}>{RELATIONS.map(r=><Pressable key={r} accessibilityRole="radio" accessibilityState={{selected:r===relation}} disabled={saving} onPress={()=>{setRelation(r);setDirty(true);setShowRelations(false);}} style={{minHeight:44,padding:12,borderRadius:10,backgroundColor:r===relation?p.soft:p.bg}}><FT color={r===relation?p.accent:p.ink}>{r}</FT></Pressable>)}</View>:null}<FT kind="medium">{t('family:settings.whatsappLabel')}</FT><TextInput accessibilityLabel={t('family:settings.whatsappLabel')} value={whatsapp} editable={!saving} onChangeText={v=>{setWhatsapp(v);setDirty(true);}} keyboardType="phone-pad" placeholder={t('auth:phone.phoneLabel')} placeholderTextColor={p.muted} style={{fontFamily:F.regular,fontSize:15,color:p.ink,borderWidth:1,borderColor:p.border,borderRadius:12,padding:13,minHeight:50}}/><FamilyButton label={t('common:actions.saveChanges')} busy={saving} disabled={!dirty} onPress={()=>void save()}/></FamilyCard>
 </>:<FamilyNotice title={t('errors:NOT_FOUND')} retry={result.retry}/>}
 <MemberLocationSharingControl p={rp}/>
 <AppLanguageControl p={rp}/>
 <AppearanceControl p={rp}/>
 <FamilySection title={t('patient:settings.title')}/><FamilyCard><FamilyRow icon="notifications-outline" title={t('family:settings.notifications')} subtitle={t('notifications:settings.title')} onPress={()=>navigation.navigate('NotificationSettingsScreen')}/></FamilyCard>
 <FamilySection title={t('careCircle:manage.title')}/><FamilyCard>{activeCircle?<><FamilyRow icon="people-outline" title={activeCircle.name} subtitle={isOwner?t('careCircle:roles.OWNER'):t('careCircle:roles.FAMILY')} onPress={()=>navigation.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/>{!isOwner?<FamilyButton label={t('careCircle:manage.leaveCircle')} danger onPress={leave}/>:<FT color={p.muted} size={12}>{t('errors:OWNER_CANNOT_LEAVE')}</FT>}</>:<><FamilyButton label={t('careCircle:create.submit')} onPress={()=>navigation.navigate('CreateCareCircleScreen')}/><FamilyButton label={t('careCircle:join.title')} secondary onPress={()=>navigation.navigate('JoinCareCircleScreen')}/></>}</FamilyCard>
 </FamilyPage>;
};
