import React from 'react';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useFamilyContext} from '../../context/FamilyContext';
import {useAuth} from '../../context/AuthContext';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FT,FamilyButton,FamilySection,FamilyRow,FamilyAvatar,FamilyLoading,FamilyNotice,useFamilyPalette,useFamilyFocusRefresh} from '../../components/family/FamilyUI';

export const FamilyPeopleScreen:React.FC=()=>{
 const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();const {user}=useAuth();const {activeCircle,patients,careCircle,isOwner,hasPermission,isLoading,contextError,refresh,setActivePatientId}=useFamilyContext();const p=useFamilyPalette();useFamilyFocusRefresh(refresh);
 const canManage=isOwner||hasPermission('Manage Member Permissions');
 return <FamilyPage title="People" subtitle="Your care connections" onRefresh={()=>void refresh().catch(()=>{})} refreshing={isLoading}>
 {isLoading?<FamilyLoading/>:contextError&&!activeCircle?<FamilyNotice title="Care Circle unavailable" message={contextError} error retry={()=>void refresh().catch(()=>{})}/>:!activeCircle?<FamilyCard><FT size={20} kind="heading">Connect your family</FT><FT color={p.muted}>Create or join a Care Circle to coordinate care.</FT><FamilyButton label="Create a Care Circle" onPress={()=>nav.navigate('CreateCareCircleScreen')}/><FamilyButton label="Join with a code" secondary onPress={()=>nav.navigate('JoinCareCircleScreen')}/></FamilyCard>:<>
 <FamilyCard style={{backgroundColor:p.soft}}><FT color={p.accent} size={12} kind="medium">CARE CIRCLE</FT><FT size={21} kind="heading">{activeCircle.name}</FT><FT color={p.muted}>{isOwner?'You are the owner':'You are a member'}</FT><FamilyButton label="View Circle & requests" icon="people-outline" onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/>{canManage?<FamilyButton label="Invite people" icon="person-add-outline" secondary onPress={()=>nav.navigate('CareCircleInviteScreen',{circleId:activeCircle.id})}/>:null}</FamilyCard>
 <FamilySection title={`Patients (${patients.length})`}/>{patients.length?<FamilyCard>{patients.map(pt=><FamilyRow key={pt.id} leading={<FamilyAvatar name={pt.name} uri={pt.photo_url}/>} title={pt.name} subtitle={[pt.relationship_label,pt.care_mode==='SELF'?'Self-managed':pt.care_mode==='ASSISTED'?'Assisted care':null].filter(Boolean).join(' · ')||undefined} onPress={()=>{setActivePatientId(pt.id);nav.navigate('PatientOverviewScreen',{patientId:pt.id,patientName:pt.name});}}/>)}</FamilyCard>:<FamilyNotice title="No patients currently listed" message="Manage invitations in your Care Circle."/>}
 <FamilySection title="Circle members"/>{careCircle.length?<FamilyCard>{careCircle.map(m=><FamilyRow key={m.id} leading={<FamilyAvatar name={m.name} uri={m.photo_url}/>} title={`${m.name}${m.user_id===user?.id?' (you)':''}`} subtitle={m.is_owner||m.role_in_circle==='OWNER'?'Owner':m.user_global_role==='PATIENT'?'Patient':m.role_in_circle==='CAREGIVER'||m.user_global_role==='CAREGIVER'?'Caregiver':'Family member'} onPress={canManage&&!m.is_owner&&m.role_in_circle!=='OWNER'&&m.user_id!==user?.id&&m.user_global_role!=='PATIENT'&&(m.user_global_role==='FAMILY'||m.user_global_role==='CAREGIVER'||m.role_in_circle==='CAREGIVER')?()=>nav.navigate('CareCirclePermissionsScreen',{circleId:activeCircle.id,memberId:m.id,memberName:m.name}):undefined}/>)}</FamilyCard>:<FamilyNotice title="No members currently listed" retry={()=>void refresh().catch(()=>{})}/>}
 <FT size={12} color={p.muted}>Circle membership does not imply assignment to every patient. Manage approvals, permissions and removal in Circle management.</FT>
 </>}
 </FamilyPage>;
};
