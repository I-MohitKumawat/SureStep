import React from 'react';
import {ScrollView} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {CaregiverStackParams} from '../../types/navigation.types';
import {ScreenContainer} from '../../components/shared/ScreenContainer';
import {AccountPhoto,AppearanceControl,SignOutControl} from '../../components/ui/AccountControls';
import {RButton,RCard,RRow,RText} from '../../components/ui/RoleUI';
import {useRolePalette} from '../../theme/rolePalette';
export const CaregiverSettingsScreen:React.FC<NativeStackScreenProps<CaregiverStackParams,'CaregiverSettingsScreen'>>=({navigation})=>{const p=useRolePalette('CAREGIVER');return <ScreenContainer edges={['top','bottom','left','right']} style={{backgroundColor:p.bg,paddingHorizontal:0}}><ScrollView contentContainerStyle={{padding:16,gap:14}}><RButton p={p} secondary icon="chevron-back" label="Back" onPress={()=>navigation.goBack()}/><RText p={p} bold size={25}>Settings</RText><AccountPhoto p={p}/><RCard p={p}><RRow p={p} title="Professional profile" icon="person-outline" onPress={()=>navigation.navigate('CaregiverProfileEditScreen')}/><RRow p={p} title="Notification preferences" icon="notifications-outline" onPress={()=>navigation.navigate('NotificationSettingsScreen')}/><RRow p={p} title="Join a Circle" icon="people-outline" onPress={()=>navigation.navigate('JoinCareCircleScreen')}/></RCard><AppearanceControl p={p}/><SignOutControl p={p}/></ScrollView></ScreenContainer>;};
