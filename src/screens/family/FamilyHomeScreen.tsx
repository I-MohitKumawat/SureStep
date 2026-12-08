import {useRolePalette} from '../../theme/rolePalette';
import {RCard,RText,RIcon,RTile,RRow,RProgress} from '../../components/ui/RoleUI';
import React, {useCallback} from 'react';
import {View} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useAuth} from '../../context/AuthContext';
import {useFamilyContext} from '../../context/FamilyContext';
import {listCircleSafetyAlerts} from '../../services/safetyService';
import {fetchTodayOccurrences} from '../../services/routineService';
import type {FamilyStackParams} from '../../types/navigation.types';
import {FamilyPage,FamilyCard,FT,FamilyButton,FamilyIconButton,FamilySection,FamilyRow,FamilyLoading,FamilyNotice,PatientChoice,FamilyAvatar,useFamilyPalette,useFamilyRead,useFamilyFocusRefresh} from '../../components/family/FamilyUI';
import {useAppTranslation} from '../../i18n';
import {formatLocalizedWeekdayDate} from '../../i18n/formatting';

export const FamilyHomeScreen:React.FC=()=>{
  const nav=useNavigation<NativeStackNavigationProp<FamilyStackParams>>();
  const {user,appLocale}=useAuth();const {activeCircle,patients,activePatient,isLoading,contextError,refresh,setActivePatientId,isOwner,hasPermission}=useFamilyContext();const p=useFamilyPalette();const rp=useRolePalette('FAMILY');
  const {t}=useAppTranslation(['family','common','patient','safety','careCircle','caregiver','notifications','errors']);
  const circleId=activeCircle?.id;const selected=patients.find(pt=>pt.id===activePatient?.id);const patientId=selected?.id;const patientName=selected?.name;
  useFamilyFocusRefresh(refresh);
  const readAlerts=useCallback(()=>listCircleSafetyAlerts(circleId!),[circleId]);
  const readRoutines=useCallback(()=>fetchTodayOccurrences(patientId!),[patientId]);
  const alerts=useFamilyRead(user?.id&&circleId?`${user.id}:${circleId}`:null,readAlerts);
  const routines=useFamilyRead(user?.id&&circleId&&patientId?`${user.id}:${circleId}:${patientId}`:null,readRoutines);
  const openAlerts=alerts.data?.filter(a=>a.status!=='RESOLVED');
  const today=routines.data?.filter(r=>r.status!=='CANCELLED'&&!r.is_optional);const done=today?.filter(r=>r.status==='COMPLETED').length??0;
  const overdue=today?.filter(r=>r.status==='OVERDUE').length??0;
  const greeting=new Date().getHours()<12?t('patient:home.greetingMorning'):new Date().getHours()<17?t('patient:home.greetingAfternoon'):t('patient:home.greetingEvening');
  const reload=()=>{void refresh().catch(()=>{});alerts.retry();routines.retry();};
  return <FamilyPage title={t('common:appName')} subtitle={t('common:roles.FAMILY')} right={<View className="flex-row gap-2"><FamilyIconButton icon="notifications-outline" label={t('notifications:history.title')} onPress={()=>nav.navigate('NotificationHistoryScreen')}/><FamilyIconButton icon="settings-outline" label={t('patient:settings.title')} onPress={()=>nav.navigate('FamilySettingsScreen')}/></View>} onRefresh={reload} refreshing={alerts.loading||routines.loading}>
    <FamilyCard style={{backgroundColor:p.surface}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:14}}>
        <FamilyAvatar name={user?.name||t('common:roles.FAMILY')} uri={user?.photo_url} size={64}/>
        <View style={{flex:1,minWidth:0,gap:3}}><FT color={p.muted}>{greeting}</FT><FT kind="heading" size={24}>{user?.name||t('common:roles.FAMILY')}</FT><FT size={13} color={p.muted}>{formatLocalizedWeekdayDate(new Date(),appLocale)}</FT></View>
      </View>
    </FamilyCard>
    {isLoading?<FamilyLoading/>:contextError?<FamilyNotice title={t('errors:GENERIC')} error retry={reload}/>:!activeCircle?<FamilyCard style={{backgroundColor:p.soft}}><RIcon p={rp} icon="people-outline" size={56}/><FT size={24} kind="heading">{t('family:home.noCircleTitle')}</FT><FT color={p.muted}>{t('family:home.noCircleBody')}</FT><FamilyButton label={t('family:home.createCircle')} onPress={()=>nav.navigate('CreateCareCircleScreen')}/><FamilyButton secondary label={t('family:home.joinCircle')} onPress={()=>nav.navigate('JoinCareCircleScreen')}/></FamilyCard>:<>
      <RCard p={rp} tint><RRow p={rp} icon="people-outline" title={activeCircle.name} detail={`${patients.length} ${t('common:tabs.patients')}`} onPress={()=>nav.navigate('CareCircleManageScreen',{circleId:activeCircle.id})}/>{patients.length>0?<PatientChoice patients={patients} selected={patientId} onSelect={setActivePatientId}/>:isOwner||hasPermission('Manage Member Permissions')?<FamilyButton label={t('careCircle:invite.title')} onPress={()=>nav.navigate('CareCircleInviteScreen',{circleId:activeCircle.id})}/>:<FT color={p.muted}>{t('careCircle:manage.noCircleSubtitle')}</FT>}</RCard>
      {alerts.loading?<FamilyLoading/>:alerts.error?<FamilyNotice title={t('errors:GENERIC')} error retry={alerts.retry}/>:<FamilyCard style={{backgroundColor:openAlerts?.length?p.dangerBg:p.surface}}><FamilyRow icon={openAlerts?.length?'alert-circle-outline':'notifications-outline'} danger={!!openAlerts?.length} title={openAlerts?.length?t('family:home.openAlerts',{count:openAlerts.length}):t('family:home.allClear')} onPress={()=>nav.navigate('FamilyAlertsScreen')}/>{openAlerts?.slice(0,2).map(a=><FamilyRow key={a.id} danger icon="warning-outline" title={a.alert_type==='SOS_MANUAL'?t('safety:alerts.types.SOS'):t('safety:alerts.types.ZONE_BREACH')} subtitle={a.patient_name||patients.find(pt=>pt.id===a.patient_id)?.name||t('common:roles.PATIENT')} onPress={()=>nav.navigate('AlertDetailScreen',{alertId:a.id,circleId,patientId:a.patient_id})}/>)}</FamilyCard>}
      {patientId&&selected?<>
        <FamilyCard><FamilyRow leading={<FamilyAvatar name={selected.name} uri={selected.photo_url} size={54}/>} title={selected.name} subtitle={t('family:overview.title')} onPress={()=>nav.navigate('PatientOverviewScreen',{patientId,patientName})}/><FamilyButton label={t('family:overview.title')} onPress={()=>nav.navigate('PatientOverviewScreen',{patientId,patientName})}/></FamilyCard>
        <FamilySection title={t('family:home.routinesToday')}/>
        {routines.loading?<FamilyLoading/>:routines.error?<FamilyNotice title={t('errors:GENERIC')} error retry={routines.retry}/>:<RCard p={rp}><View className="flex-row items-center gap-3"><RIcon p={rp} icon="calendar-outline" size={56}/><View className="flex-1"><RText p={rp} size={25} bold>{done} / {today?.length??0}</RText><RText p={rp} muted size={13}>{today?.length?t('common:account.progressLabel',{done,total:today.length}):t('patient:home.nothingScheduledToday')}</RText></View>{overdue>0?<RText p={rp} color={p.warning} bold>{t('caregiver:dashboard.overdueCount',{count:overdue})}</RText>:null}</View><RProgress p={rp} done={done} total={today?.length??0}/><FamilyButton secondary label={t('family:home.viewRoutines')} onPress={()=>nav.navigate('PatientRoutinesScreen',{patientId,patientName})}/></RCard>}
        <View className="flex-row gap-3"><RTile p={rp} title={t('family:home.viewSafety')} icon="location-outline" onPress={()=>nav.navigate('PatientSafetyScreen',{patientId,patientName})}/><RTile p={rp} title={t('safety:safeZones.title')} icon="shield-checkmark-outline" onPress={()=>nav.navigate('PatientSafeZonesScreen',{circleId:activeCircle.id,patientId,patientName})}/></View>
        <RCard p={rp} tint><View className="flex-row items-center gap-3"><RIcon p={rp} icon="images-outline" size={54}/><View className="flex-1"><RText p={rp} bold size={20}>{t('family:home.viewMemories')}</RText><RText p={rp} muted size={13}>{patientName}</RText></View></View><FamilyButton label={isOwner||hasPermission('Manage Patient Memories')?t('patient:memories.addMemory'):t('family:home.viewMemories')} onPress={()=>nav.navigate('PatientMemoriesScreen',{patientId,patientName})}/></RCard>
      </>:<FamilyNotice title={t('family:home.noCircleTitle')} message={t('family:home.noCircleBody')}/>}
    </>}
  </FamilyPage>;
};
