import React from 'react';
import {ScrollView} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {CaregiverStackParams} from '../../types/navigation.types';
import {ScreenContainer} from '../../components/shared/ScreenContainer';
import {AccountPhoto,AppLanguageControl,AppearanceControl,MemberLocationSharingControl,SignOutControl} from '../../components/ui/AccountControls';
import {RButton,RCard,RRow,RText} from '../../components/ui/RoleUI';
import {useRolePalette} from '../../theme/rolePalette';
import {useAppTranslation} from '../../i18n';

export const CaregiverSettingsScreen:React.FC<NativeStackScreenProps<CaregiverStackParams,'CaregiverSettingsScreen'>>=({navigation})=>{
  const p=useRolePalette('CAREGIVER');
  const {t}=useAppTranslation(['caregiver','common','careCircle','notifications']);
  return (
    <ScreenContainer edges={['top','bottom','left','right']} style={{backgroundColor:p.bg,paddingHorizontal:0}}>
      <ScrollView contentContainerStyle={{padding:16,gap:14}}>
        <RButton p={p} secondary icon="chevron-back" label={t('common:actions.back')} onPress={()=>navigation.goBack()}/>
        <RText p={p} bold size={25}>{t('caregiver:settings.title')}</RText>
        <AccountPhoto p={p}/>
        <RCard p={p}>
          <RRow p={p} title={t('caregiver:dashboard.professionalProfile')} icon="person-outline" onPress={()=>navigation.navigate('CaregiverProfileEditScreen')}/>
          <RRow p={p} title={t('notifications:settings.title')} icon="notifications-outline" onPress={()=>navigation.navigate('NotificationSettingsScreen')}/>
          <RRow p={p} title={t('careCircle:join.title')} icon="people-outline" onPress={()=>navigation.navigate('JoinCareCircleScreen')}/>
        </RCard>
        <MemberLocationSharingControl p={p}/>
        <AppLanguageControl p={p}/>
        <AppearanceControl p={p}/>
        <SignOutControl p={p}/>
      </ScrollView>
    </ScreenContainer>
  );
};
