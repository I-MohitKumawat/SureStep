import {View} from 'react-native';
import {useRolePalette} from '../../theme/rolePalette';
import {RCard,RText,RIcon,RTile} from '../../components/ui/RoleUI';
import React,{useCallback} from 'react';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import apiClient from '../../services/apiClient';
import {mapCaregiverRow} from '../../services/relationshipService';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FamilyButton,FamilySection,FamilyRow,FamilyAvatar,FamilyLoading,FamilyNotice,PatientChoice,useFamilyRead,useFamilyFocusRefresh} from '../../components/family/FamilyUI';

export const FamilyCareScreen:React.FC=()=>{
 const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();const {user}=useAuth();const {activeCircle,activePatient,patients,isOwner,hasPermission,isLoading,contextError,refresh,setActivePatientId}=useFamilyContext();const rp=useRolePalette('FAMILY');useFamilyFocusRefresh(refresh);
 const circleId=activeCircle?.id;const selected=patients.find(pt=>pt.id===activePatient?.id);const patientId=selected?.id;const patientName=selected?.name;const canSearch=isOwner||hasPermission('Search/Request Caregivers');
 // Use the existing patient-scoped caregiver roster contract.
 const read=useCallback(async()=>{const res=await apiClient.get('/relationships/my-caregivers',{params:{patientId}});const rows=res.data?.data?.caregivers??res.data?.caregivers;if(!Array.isArray(rows))throw new Error('Unexpected caregiver response');return rows.map(mapCaregiverRow);},[patientId]);
 const team=useFamilyRead(user?.id&&circleId&&patientId?`${user.id}:${circleId}:${patientId}`:null,read);
 const reload=()=>{void refresh().catch(()=>{});team.retry();};
 return <FamilyPage title="Care" onRefresh={reload} refreshing={team.loading}>
 {isLoading?<FamilyLoading/>:contextError?<FamilyNotice title="Care Circle unavailable" error retry={reload}/>:!activeCircle?<RCard p={rp} tint><RIcon p={rp} icon="people-outline" size={52}/><RText p={rp} size={22} bold>Connect your loved one</RText><FamilyButton label="Create a Care Circle" onPress={()=>nav.navigate('CreateCareCircleScreen')}/><FamilyButton secondary label="Join with a code" onPress={()=>nav.navigate('JoinCareCircleScreen')}/></RCard>:<>
 {patients.length?<PatientChoice patients={patients} selected={patientId} onSelect={setActivePatientId}/>:<FamilyNotice title="Connect a patient first"/>}
 {patientId&&canSearch?<RCard p={rp} tint><RIcon p={rp} icon="heart-outline" size={56}/><RText p={rp} size={24} bold>Find professional care</RText><RText p={rp} muted>Explore profiles, availability and skills for {patientName}.</RText><FamilyButton label="Browse caregivers" icon="search-outline" onPress={()=>nav.navigate('CareDiscoveryScreen',{targetPatientId:patientId,targetPatientName:patientName})}/></RCard>:null}
 {patientId&&canSearch?<RCard p={rp}><RText p={rp} bold size={19}>Care requirements</RText><RText p={rp} muted>Describe the support you need without revealing private patient details.</RText><FamilyButton label="Post what you need" icon="add-outline" onPress={()=>nav.navigate('CareRequirementEditorScreen',{patientId})}/><FamilyButton secondary label="My care requirements" onPress={()=>nav.navigate('CareRequirementsScreen',{patientId})}/></RCard>:null}
 <View className="flex-row gap-3">{patientId&&canSearch?<RTile p={rp} title="Care requests" icon="mail-outline" onPress={()=>nav.navigate('CareRequestsListScreen',{targetPatientId:patientId,targetPatientName:patientName})}/>:null}<RTile p={rp} title="Care Circle" icon="people-outline" onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/></View>
 {patientId?<><FamilySection title="Care team"/>{team.loading?<FamilyLoading/>:team.error?<FamilyNotice title="Care team unavailable" error retry={team.retry}/>:!team.data?.length?<RCard p={rp}><RIcon p={rp} icon="people-outline"/><RText p={rp} bold>No assigned caregivers</RText></RCard>:<FamilyCard>{team.data.map((cg,i)=><FamilyRow key={`${cg.id}:${i}`} leading={<FamilyAvatar name={cg.name} uri={cg.photoUrl||cg.profile_photo_url}/>} title={cg.name} subtitle={[cg.specialty||cg.professional_role,(cg.status||'').toUpperCase()==='NOTICE_PERIOD'?'Notice period':undefined].filter(Boolean).join(' · ')}/>)}</FamilyCard>}</>:null}
 </>}
 </FamilyPage>;
};
