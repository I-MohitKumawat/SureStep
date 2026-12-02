import React,{useCallback} from 'react';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import apiClient from '../../services/apiClient';
import {mapCaregiverRow} from '../../services/relationshipService';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FT,FamilyButton,FamilySection,FamilyRow,FamilyAvatar,FamilyLoading,FamilyNotice,PatientChoice,useFamilyPalette,useFamilyRead,useFamilyFocusRefresh} from '../../components/family/FamilyUI';

export const FamilyCareScreen:React.FC=()=>{
 const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();const {user}=useAuth();const {activeCircle,activePatient,patients,isOwner,hasPermission,isLoading,contextError,refresh,setActivePatientId}=useFamilyContext();const p=useFamilyPalette();useFamilyFocusRefresh(refresh);
 const circleId=activeCircle?.id;const selected=patients.find(pt=>pt.id===activePatient?.id);const patientId=selected?.id;const patientName=selected?.name;const canSearch=isOwner||hasPermission('Search/Request Caregivers');
 // Existing relationship endpoint returns a caller-wide roster, not a guaranteed patient-scoped roster.
 const read=useCallback(async()=>{const res=await apiClient.get('/relationships/my-caregivers');const rows=res.data?.data?.caregivers??res.data?.caregivers;if(!Array.isArray(rows))throw new Error('Unexpected caregiver response');return rows.map(mapCaregiverRow);},[]);
 const team=useFamilyRead(user?.id&&circleId?`${user.id}:${circleId}`:null,read);
 const reload=()=>{void refresh().catch(()=>{});team.retry();};
 return <FamilyPage title="Care" subtitle="Coordinate professional support" onRefresh={reload} refreshing={team.loading}>
 {isLoading?<FamilyLoading/>:contextError&&!activeCircle?<FamilyNotice title="Care Circle unavailable" message={contextError} error retry={reload}/>:!activeCircle?<FamilyCard><FT size={20} kind="heading">Start with a Care Circle</FT><FT color={p.muted}>Connect your loved one before arranging care.</FT><FamilyButton label="Create a Care Circle" onPress={()=>nav.navigate('CreateCareCircleScreen')}/><FamilyButton label="Join with a code" secondary onPress={()=>nav.navigate('JoinCareCircleScreen')}/></FamilyCard>:<>
 {patients.length>0?<PatientChoice patients={patients} selected={patientId} onSelect={setActivePatientId}/>:<FamilyNotice title="No patient currently listed" message="Connect a patient before requesting care."/>}
 {patientId&&canSearch?<FamilyCard style={{backgroundColor:p.soft}}><FT size={20} kind="heading">Find a caregiver</FT><FT color={p.muted}>Browse professional profiles for {patientName}.</FT><FamilyButton label="Browse caregivers" icon="search-outline" onPress={()=>nav.navigate('CareDiscoveryScreen',{targetPatientId:patientId,targetPatientName:patientName})}/></FamilyCard>:patientId?<FamilyNotice title="Caregiver discovery is managed by your Circle" message="Ask an authorized member to arrange professional care."/>:null}
 {patientId?<FamilyCard><FamilyRow icon="document-text-outline" title="Care requests" subtitle={`Requests for ${patientName}`} onPress={()=>nav.navigate('CareRequestsListScreen',{targetPatientId:patientId,targetPatientName:patientName})}/></FamilyCard>:null}
 <FamilySection title="Connected caregivers"/>
 {team.loading?<FamilyLoading/>:team.error?<FamilyNotice title="Care team unavailable" message="Could not retrieve caregiver connections." error retry={team.retry}/>:!team.data?.length?<FamilyNotice title="No caregivers currently listed" message="Your professional care connections will appear here."/>:<FamilyCard><FT size={12} color={p.muted}>Your account's care connections. Patient assignments are managed in Care Circle.</FT>{team.data.map((cg,i)=><FamilyRow key={`${cg.id}:${i}`} leading={<FamilyAvatar name={cg.name} uri={cg.photoUrl||cg.profile_photo_url}/>} title={cg.name} subtitle={[cg.specialty||cg.professional_role,(cg.status||'').toUpperCase()==='NOTICE_PERIOD'?'Notice period':(cg.status||'').toUpperCase()==='ACTIVE'?'Active relationship':undefined].filter(Boolean).join(' · ')} />)}<FamilyButton label="Manage Circle & assignments" secondary onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/></FamilyCard>}
 </>}
 </FamilyPage>;
};
