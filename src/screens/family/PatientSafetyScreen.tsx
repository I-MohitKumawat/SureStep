import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useFamilyContext } from '../../context/FamilyContext';
import { PatientLiveSafetyScreen } from '../../components/safety/PatientLiveSafetyScreen';

type Props=NativeStackScreenProps<FamilyStackParams,'PatientSafetyScreen'>;
/** Family route: same map as Caregiver; verified owner may resolve an incident. */
export const PatientSafetyScreen:React.FC<Props>=({navigation,route})=>{
  const {patientId}=route.params;
  const {activeCircle}=useFamilyContext();
  return <PatientLiveSafetyScreen role="FAMILY" patientId={patientId} circleId={activeCircle?.id}
    onBack={()=>navigation.goBack()}
    onZones={(circleId,name)=>navigation.navigate('PatientSafeZonesScreen',{circleId,patientId,patientName:name})}
    onCircle={(circleId)=>navigation.navigate('CareCircleManageScreen',{circleId})}
    onAlertDetail={(alert,circleId)=>navigation.navigate('AlertDetailScreen',{alertId:alert.id,circleId,patientId})}/>;
};
