import React from 'react';
import { Alert } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RButton, RCard, RText, RRow } from '../../components/ui/RoleUI';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, LoadState, useMarketRead, useMarketAction, useMarketPalette, confirmAction, labelFor, rateLabel } from './MarketplaceUI';
import { useAppTranslation } from '../../i18n';
export function CaregiverServicesScreen({ navigation }: NativeStackScreenProps<CaregiverStackParams, 'CaregiverServicesScreen'>) {
    const p = useMarketPalette();
    const { t } = useAppTranslation(['marketplace']);
    const q = useMarketRead('professional-services', marketplace.profile);
    const a = useMarketAction();
    const profile = q.data?.profile;
    const readiness = q.data?.readiness;
    return <MarketPage p={p} title={t('marketplace:caregiverServices.myServicesTitle')} subtitle={t('marketplace:caregiverServices.myServicesSubtitle')} back={navigation.goBack}>
  <LoadState p={p} {...q} retry={() => void q.reload()}/>
  {profile && readiness ? <>
   <RCard p={p} tint><RText p={p} bold size={20}>{readiness.isEligibleForDirectory ? t('marketplace:caregiverServices.listedInDirectory') : profile.directoryVisibleConsent ? t('marketplace:caregiverServices.publishingNotComplete') : t('marketplace:caregiverServices.profilePrivate')}</RText>
    <RText p={p} muted>{t('marketplace:caregiverServices.summaryLine', { count: readiness.publishedServicesCount, review: labelFor(profile.publicationReviewStatus), availability: labelFor(profile.availabilityStatus || 'AVAILABLE') })}</RText>
    <RText p={p} size={13} muted>{t('marketplace:caregiverServices.sequenceHint')}</RText>
    {readiness.missingRequirements?.length ? <RText p={p} size={13}>{t('marketplace:caregiverServices.missingPrefix', { fields: readiness.missingRequirements.map(labelFor).join(' · ') })}</RText> : null}
    <RButton p={p} secondary label={t('marketplace:caregiverServices.editProfProfile')} onPress={() => navigation.navigate('CaregiverProfileEditScreen')}/>
    <RButton p={p} busy={a.busy} label={profile.directoryVisibleConsent ? t('marketplace:caregiverServices.hideMyProfile') : t('marketplace:caregiverServices.allowVisibility')} onPress={() => confirmAction(profile.directoryVisibleConsent ? t('marketplace:caregiverServices.hideProfileTitle') : t('marketplace:caregiverServices.allowDiscoveryTitle'), profile.directoryVisibleConsent ? t('marketplace:caregiverServices.hideProfileBody') : t('marketplace:caregiverServices.allowDiscoveryBody'), () => void a.run(() => marketplace.visibility({ directoryVisibleConsent: !profile.directoryVisibleConsent }), () => void q.reload()))}/>
    <RRow p={p} title={t('marketplace:caregiverServices.weeklyAvailability')} icon="calendar-outline" onPress={() => navigation.navigate('CaregiverAvailabilityScreen')}/>
   </RCard>
   <RButton p={p} label={t('marketplace:caregiverServices.createServiceBtn')} icon="add-outline" onPress={() => navigation.navigate('CaregiverServiceEditorScreen', {})}/>
   {q.data?.services?.filter(s => !s.archivedAt).length === 0 ? <RCard p={p}><RText p={p} muted>{t('marketplace:caregiverServices.emptyServices')}</RText></RCard> : null}
   {q.data?.services?.filter(s => !s.archivedAt).map(s => <RCard p={p} key={s.id}>
    <RText p={p} bold size={19}>{s.title || t('marketplace:caregiverServices.untitledService')}</RText><RText p={p} color={p.accent} size={13}>{s.isPublished ? t('marketplace:caregiverServices.publishedBadge') : t('marketplace:caregiverServices.privateDraftBadge')} · {labelFor(s.publicationReviewStatus)}</RText>
    <RText p={p} muted>{[s.serviceCity, s.summary].filter(Boolean).join(' · ') || t('marketplace:caregiverServices.addServiceDetailsHint')}</RText><RText p={p} bold>{rateLabel(s.rateType, s.rateAmountInr)}</RText>
    {!s.isPublished && s.missingPublishFields?.length ? <RText p={p} muted size={13}>{t('marketplace:requirements.toPublishPrefix', { fields: s.missingPublishFields.map(labelFor).join(', ') })}</RText> : null}
    <RButton p={p} secondary label={t('marketplace:caregiverServices.editServiceBtn')} onPress={() => navigation.navigate('CaregiverServiceEditorScreen', { serviceId: s.id })}/>
    <RButton p={p} busy={a.busy} label={s.isPublished ? t('marketplace:caregiverServices.unpublishBtn') : t('marketplace:caregiverServices.publishServiceBtn')} onPress={() => { if (!s.isPublished && (!s.isReadyToPublish || !profile.directoryVisibleConsent)) {
                Alert.alert(t('marketplace:caregiverServices.notReadyTitle'), t('marketplace:caregiverServices.notReadyBody'));
                return;
            } confirmAction(s.isPublished ? t('marketplace:caregiverServices.unpublishTitle') : t('marketplace:caregiverServices.publishServiceBtn'), s.isPublished ? t('marketplace:caregiverServices.unpublishBody') : t('marketplace:caregiverServices.publishBody'), () => void a.run(() => marketplace.publishService(s.id, !s.isPublished), () => void q.reload())); }}/>
    <RButton p={p} danger busy={a.busy} label={t('marketplace:caregiverServices.archiveServiceBtn')} onPress={() => confirmAction(t('marketplace:caregiverServices.archiveTitle'), t('marketplace:caregiverServices.archiveBody'), () => void a.run(() => marketplace.archiveService(s.id), () => void q.reload()), true)}/>
   </RCard>)}
  </> : null}
 </MarketPage>;
}
