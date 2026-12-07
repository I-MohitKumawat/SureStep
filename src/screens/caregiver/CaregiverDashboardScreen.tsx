import React from 'react';
import {ActivityIndicator,Alert,Pressable,RefreshControl,ScrollView,TextInput,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {ScreenContainer} from '../../components/shared/ScreenContainer';
import {KeyboardAwareScreenContainer,useKeyboardScrollIntoView} from '../../components/shared/KeyboardAwareContainer';
import {useCaregiverDashboard} from '../../hooks/useCaregiverDashboard';
import {useRolePalette} from '../../theme/rolePalette';
import {RAvatar,RButton,RCard,RIcon,RProgress,RRow,RText,RTile} from '../../components/ui/RoleUI';
import {AccountPhoto,AppearanceControl,SignOutControl} from '../../components/ui/AccountControls';
import {DashboardBottomBar} from '../../components/caregiver/dashboard/DashboardBottomBar';
import type {Patient} from '../../types/caregiverDashboard.types';
import type {CaregiverStackParams} from '../../types/navigation.types';
import {openPhoneDialer} from '../../utils/emergencyUtils';
type Props=NativeStackScreenProps<CaregiverStackParams,'CaregiverTriageScreen'>;
export const CaregiverDashboardScreen:React.FC<Props>=({navigation})=>{
 const d=useCaregiverDashboard();const p=useRolePalette('CAREGIVER');const scrollProps=useKeyboardScrollIntoView();
 const requests=()=>navigation.navigate('CareRequestsListScreen',{initialTab:'ALL'});
 const profile=()=>navigation.navigate('CaregiverProfileEditScreen');
 const join=()=>navigation.navigate('JoinCareCircleScreen');
 const open=(patient:Patient)=>navigation.navigate('CaregiverPatientDetailScreen',{patientId:patient.id,patientName:patient.name});
 const call=async(patient:Patient)=>{const res=await openPhoneDialer(patient.phone);if(!res.ok){Alert.alert(res.reason==='invalid'?'Phone unavailable':'Unable to call',res.reason==='invalid'?'No phone number is available.':`Could not open the dialer for ${res.phone||patient.name}.`);}};
 const alertFeed=()=>navigation.navigate('CaregiverAlertFeedScreen');
 const patientCard=(patient:Patient)=>{const incidents=d.activeAlerts.filter(a=>a.patient_id===patient.id&&a.status!=='RESOLVED');return <RCard p={p} key={patient.id}><Pressable onPress={()=>open(patient)} accessibilityRole="button" className="flex-row items-center gap-3"><RAvatar p={p} name={patient.name} uri={patient.photoUrl}/><View className="flex-1 gap-1"><RText p={p} bold size={18}>{patient.name}</RText><RText p={p} size={13} muted>{patient.city||'Assigned patient'}</RText></View><Ionicons name="chevron-forward" size={20} color={p.muted}/></Pressable>{d.alertsAvailable&&incidents.length>0?<RText p={p} bold color={p.danger}>{incidents.length} open {incidents.length===1?'incident':'incidents'}</RText>:null}{patient.tasksAvailable?<><RText p={p} size={14} bold>{patient.completedTasks} / {patient.totalTasks} routines complete</RText><RProgress p={p} done={patient.completedTasks} total={patient.totalTasks}/>{patient.overdueTasks>0?<RText p={p} color={p.dark?'#FCD34D':'#92400E'} size={13}>{patient.overdueTasks} overdue</RText>:null}</>:<RText p={p} muted size={13}>Routine status unavailable</RText>}<View className="flex-row gap-2"><View className="flex-1"><RButton p={p} secondary icon="call-outline" label="Call" onPress={()=>void call(patient)}/></View><View className="flex-1"><RButton p={p} secondary icon="location-outline" label="Location" onPress={()=>navigation.navigate('CaregiverPatientMapScreen',{patientId:patient.id,patientName:patient.name})}/></View></View></RCard>;};
 const status=d.loading?'Loading…':d.error?'Unavailable':String(d.patients.length);
 return <ScreenContainer edges={['top','left','right']} style={{paddingHorizontal:0,paddingVertical:0,backgroundColor:p.bg}}>
  <KeyboardAwareScreenContainer applyBottomSafeArea>
  <View className="flex-row items-center gap-3 px-4 py-3"><View className="flex-1"><RText p={p} size={24} bold>{d.activeTab==='Home'?'SureStep':d.activeTab==='Work'?'Work':d.activeTab==='Alerts'?'Alerts':'Profile'}</RText>{d.activeTab==='Home'?<RText p={p} muted size={14}>Hello, {d.firstName}</RText>:null}</View><Pressable accessibilityRole="button" accessibilityLabel={`Notification history${d.notificationCount>0?', unread notifications':''}`} onPress={()=>navigation.navigate('NotificationHistoryScreen')} className="h-12 w-12 rounded-[14px] items-center justify-center border" style={{backgroundColor:p.surface,borderColor:p.border}}><Ionicons name="notifications-outline" size={23} color={p.accent}/>{d.notificationCount>0?<View className="absolute top-2 right-2 h-2 w-2 rounded-full" style={{backgroundColor:p.danger}}/>:null}</Pressable><Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" onPress={()=>d.setActiveTab('Settings')}><RAvatar p={p} name={d.caregiverName} uri={d.caregiverPhoto} size={46}/></Pressable></View>
  <ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} key={d.activeTab} className="flex-1" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:16,paddingBottom:24,gap:14,width:'100%',maxWidth:760,alignSelf:'center'}} refreshControl={<RefreshControl refreshing={d.refreshing} onRefresh={d.handleRefresh} tintColor={p.accent} colors={[p.primary]}/> }>
  {d.activeTab==='Home'?<>
    {d.loading?<ActivityIndicator color={p.accent}/>:d.error?<RCard p={p}><RText p={p} bold>Care information unavailable</RText><RButton p={p} secondary label="Try again" onPress={()=>void d.refreshAll()}/></RCard>:null}
    {d.alertsAvailable&&d.activeAlerts.length>0?<RCard p={p} style={{backgroundColor:p.dangerBg}}><RRow p={p} icon="alert-circle-outline" title={`${d.activeAlerts.length} open incidents`} onPress={alertFeed}/></RCard>:null}
    {!d.loading&&!d.error&&d.patients.length===0?<RCard p={p} tint><RIcon p={p} icon="briefcase-outline" size={56}/><RText p={p} size={25} bold>Build your care practice</RText><RText p={p} muted>Publish your services and explore local care opportunities.</RText><RButton p={p} label="Explore work" icon="briefcase-outline" onPress={()=>navigation.navigate('CareOpportunitiesScreen')}/></RCard>:null}
    <View className="flex-row gap-3"><RTile p={p} title="Care requests" detail={d.pendingCount===null?'Count unavailable':`${d.pendingCount} pending`} icon="mail-outline" onPress={requests}/><RTile p={p} title="My patients" detail={status} icon="people-outline" onPress={()=>d.setActiveTab('Work')}/></View>
    {!d.error&&d.patients.length>0?<><RText p={p} size={20} bold>Today's care</RText>{d.sortedPatients.map(patientCard)}</>:null}
    <RCard p={p}><RRow p={p} icon="person-outline" title="Professional profile" detail={d.visibilityLabel} onPress={profile}/><RRow p={p} icon="storefront-outline" title="My services" onPress={()=>navigation.navigate('CaregiverServicesScreen')}/></RCard>
  </>:d.activeTab==='Work'?<>
    <RCard p={p} tint><RIcon p={p} icon="briefcase-outline" size={52}/><RText p={p} size={23} bold>Care opportunities</RText><RText p={p} muted>Browse care requirements or review direct requests.</RText><RButton p={p} label="Explore opportunities" icon="search-outline" onPress={()=>navigation.navigate('CareOpportunitiesScreen')}/><RButton p={p} secondary label="View care requests" icon="mail-outline" onPress={requests}/></RCard>
    <View className="flex-row gap-3"><RTile p={p} title="My services" detail="Create and publish" icon="storefront-outline" onPress={()=>navigation.navigate('CaregiverServicesScreen')}/><RTile p={p} title="Join a Circle" icon="people-outline" onPress={join}/></View>
    <RText p={p} size={20} bold>Assigned patients</RText>
    {d.loading?<ActivityIndicator color={p.accent}/>:d.error?<RCard p={p}><RText p={p} bold>Could not load patients</RText><RButton p={p} secondary label="Retry" onPress={()=>void d.refreshAll()}/></RCard>:d.patients.length===0?<RCard p={p}><RText p={p} muted>No assigned patients yet.</RText></RCard>:<><TextInput value={d.searchQuery} onChangeText={d.setSearchQuery} accessibilityLabel="Search patients" placeholder="Search patients" placeholderTextColor={p.muted} className="min-h-[48px] rounded-xl border px-4 font-inter-regular" style={{backgroundColor:p.surface,borderColor:p.border,color:p.ink}}/>{d.filteredPatients.length?d.filteredPatients.map(patientCard):<RText p={p} muted>No matching patients</RText>}</>}
  </>:d.activeTab==='Alerts'?<>
    <RCard p={p}><RIcon p={p} icon="shield-outline" size={52}/><RText p={p} bold size={22}>{d.loading?'Loading incidents…':!d.alertsAvailable?'Incident status unavailable':`${d.activeAlerts.length} open incidents`}</RText><RText p={p} muted size={13}>Incident status is not a confirmation of patient safety.</RText><RButton p={p} label="View incident feed" onPress={alertFeed}/></RCard>
    {d.alertsAvailable?d.activeAlerts.filter(a=>a.status!=='RESOLVED').map(a=><RCard p={p} key={a.id} style={{backgroundColor:p.dangerBg}}><RRow p={p} icon="alert-circle-outline" title={a.alert_type==='SOS_MANUAL'?'Emergency SOS':'Safe Zone breach'} detail={a.patient_name||d.patients.find(pt=>pt.id===a.patient_id)?.name||'Assigned patient'} onPress={alertFeed}/></RCard>):null}
  </>:<>
    <AccountPhoto p={p}/><RCard p={p}><RRow p={p} icon="briefcase-outline" title="Professional profile" detail={d.visibilityLabel} onPress={profile}/><RRow p={p} icon="storefront-outline" title="My services" onPress={()=>navigation.navigate('CaregiverServicesScreen')}/><RRow p={p} icon="calendar-outline" title="Availability" onPress={()=>navigation.navigate('CaregiverAvailabilityScreen')}/><RRow p={p} icon="people-outline" title="Join a Care Circle" onPress={join}/><RRow p={p} icon="notifications-outline" title="Notification preferences" onPress={()=>navigation.navigate('NotificationSettingsScreen')}/></RCard><AppearanceControl p={p}/><SignOutControl p={p}/>
  </>}
  </ScrollView><DashboardBottomBar activeTab={d.activeTab} notificationCount={d.notificationCount} onSelectTab={d.setActiveTab}/>
  </KeyboardAwareScreenContainer>
 </ScreenContainer>;
};
