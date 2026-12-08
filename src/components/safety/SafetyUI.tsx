import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SureStepMapView } from '../shared/SureStepMapView';
import { MapErrorBoundary } from '../shared/MapErrorBoundary';
import { openExternalMap } from '../../utils/externalMapNavigation';
import { FamilyCard, FamilyButton, FT, useFamilyPalette } from '../family/FamilyUI';
import apiClient from '../../services/apiClient';
import type { SafeZoneItem } from '../../services/careCircleService';
import type { PatientTelemetry } from '../../services/safetyService';
import i18n, { useAppTranslation } from '../../i18n';
import { formatLocalizedDateTime } from '../../i18n/formatting';
export type Coords = {latitude:number;longitude:number};
export function validCoords(lat:unknown,lng:unknown): boolean {return typeof lat==='number'&&Number.isFinite(lat)&&Math.abs(lat)<=90&&typeof lng==='number'&&Number.isFinite(lng)&&Math.abs(lng)<=180;}
export function locationCoords(t:PatientTelemetry|null|undefined):Coords|null {
  const access=t as (PatientTelemetry & {location_access_allowed?:boolean})|null|undefined;
  const freshness=t?.freshness_tier??t?.location_freshness;
  if(!t||t.sharing_enabled!==true||access?.location_access_allowed===false||!validCoords(t.latitude,t.longitude)||!['CURRENT','RECENT','STALE'].includes(freshness??'')||!t.last_ping_at||!Number.isFinite(Date.parse(t.last_ping_at)))return null;
  return {latitude:t.latitude!,longitude:t.longitude!};
}
export function dateLabel(value?:string|null){if(!value)return String(i18n.t('common:account.timeUnavailable'));return formatLocalizedDateTime(value, i18n.language);}
export async function readZones(circleId:string):Promise<SafeZoneItem[]>{const r=await apiClient.get(`/care-circles/${circleId}/safe-zones`);const rows=r.data?.data?.safe_zones??r.data?.data??r.data?.safe_zones;if(!Array.isArray(rows))throw new Error('Invalid Safe Zone response');return rows;}
export function openLocation(coords:Coords,_label:string){openExternalMap(coords,'view');}
export function LocationSummary({telemetry,zones=[],patientName=''}:{telemetry:PatientTelemetry|null;zones?:SafeZoneItem[];patientName?:string}){
  const p=useFamilyPalette();
  const {t}=useAppTranslation(['safety','common','caregiver']);
  const coords=locationCoords(telemetry);
  const freshness=telemetry?.freshness_tier??telemetry?.location_freshness??'UNAVAILABLE';
  const current=!!coords&&freshness==='CURRENT'&&telemetry?.is_low_confidence===false;
  const sharingOff=telemetry?.sharing_enabled===false;
  const heading=sharingOff?t('safety:locationConsent.disabledLabel'):!coords?t('safety:liveMap.noReliableLocation'):current?t('safety:liveMap.trackingActive'):t('safety:liveMap.trackingPaused');
  const mapZones=zones.filter(z=>z.is_active&&validCoords(z.center_lat,z.center_lng)&&Number.isFinite(z.radius_meters)&&z.radius_meters>0).map(z=>({id:z.id,name:z.name,center:{latitude:z.center_lat,longitude:z.center_lng},radius:z.radius_meters,boundaryType:z.boundary_type,color:p.accent}));
  const accuracy=telemetry?.accuracy_meters??telemetry?.accuracy_m;
  return <FamilyCard>
    <View style={{flexDirection:'row',gap:12,alignItems:'center'}}>
      <View style={{width:44,height:44,borderRadius:14,backgroundColor:p.soft,alignItems:'center',justifyContent:'center'}}><Ionicons name="location-outline" size={24} color={p.accent}/></View>
      <View style={{flex:1}}><FT size={18} kind="heading">{heading}</FT><FT color={p.muted} size={13}>{coords&&telemetry?.last_ping_at?t('safety:liveMap.lastUpdatedAt',{time:dateLabel(telemetry.last_ping_at)}):t('safety:liveMap.noReliableLocation')}</FT></View>
    </View>
    {coords?<>
      <View style={{height:300,borderRadius:16,overflow:'hidden',borderWidth:1,borderColor:p.border}}>
        <MapErrorBoundary><SureStepMapView center={coords} zones={mapZones} members={[{id:'patient',name:patientName||t('common:roles.PATIENT'),role:'PATIENT',coords,status:heading,subLabel:current?t('safety:liveMap.trackingActive'):t('safety:liveMap.trackingPaused')}]} style={{flex:1}}/></MapErrorBoundary>
      </View>
      <FT color={p.muted} size={13}>{current&&telemetry?.current_zone_name?t('safety:liveMap.insideSafeZone',{zoneName:telemetry.current_zone_name}):t('caregiver:dashboard.alertsSafetyNote')}</FT>
      <View style={{flexDirection:'row',gap:10}}>
        <View style={{flex:1,backgroundColor:p.soft,borderRadius:12,padding:12,gap:4}}><FT color={p.muted} size={12}>GPS</FT><FT kind="heading" size={18}>{typeof accuracy==='number'&&Number.isFinite(accuracy)?`${Math.round(accuracy)} m`:t('common:account.timeUnavailable')}</FT></View>
        <View style={{flex:1,backgroundColor:p.soft,borderRadius:12,padding:12,gap:4}}><FT color={p.muted} size={12}>🔋</FT><FT kind="heading" size={18}>{typeof telemetry?.battery_pct==='number'?`${telemetry.battery_pct}%`:t('common:account.timeUnavailable')}</FT></View>
      </View>
      <FamilyButton label={t('safety:alerts.navigateToLocation')} icon="navigate-outline" onPress={()=>openExternalMap(coords,'directions')}/>
    </>:<FT color={p.muted} size={14}>{sharingOff?t('safety:locationConsent.disabledLabel'):t('safety:liveMap.noReliableLocation')}</FT>}
  </FamilyCard>;
}
