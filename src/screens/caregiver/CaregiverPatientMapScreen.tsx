import React from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { PatientLiveSafetyScreen } from '../../components/safety/PatientLiveSafetyScreen';

type Props = NativeStackScreenProps<CaregiverStackParams,'CaregiverPatientMapScreen'>;
/** Caregiver route: shared live map, no owner-only controls. */
export const CaregiverPatientMapScreen:React.FC<Props>=({navigation,route})=>{
  const {patientId}=route.params;
  return <PatientLiveSafetyScreen role="CAREGIVER" patientId={patientId}
    onBack={()=>navigation.goBack()}
    onZones={(_circleId,name)=>navigation.navigate('CaregiverPatientLocationEditScreen',{patientId,patientName:name})}
    onCircle={(_circleId,name)=>navigation.navigate('CaregiverCareCircleScreen',{patientId,patientName:name})}/>;
};
