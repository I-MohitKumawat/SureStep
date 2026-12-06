import React from 'react';
import { Alert } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RButton, RCard, RText, RRow } from '../../components/ui/RoleUI';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, LoadState, useMarketRead, useMarketAction, useMarketPalette, confirmAction, labelFor, rateLabel } from './MarketplaceUI';
export function CaregiverServicesScreen({ navigation }: NativeStackScreenProps<CaregiverStackParams, 'CaregiverServicesScreen'>) {
    const p = useMarketPalette();
    const q = useMarketRead('professional-services', marketplace.profile);
    const a = useMarketAction();
    const profile = q.data?.profile;
    const readiness = q.data?.readiness;
    return <MarketPage p={p} title="My services" subtitle="Create services that families can discover." back={navigation.goBack}>
  <LoadState p={p} {...q} retry={() => void q.reload()}/>
  {profile && readiness ? <>
   <RCard p={p} tint><RText p={p} bold size={20}>{readiness.isEligibleForDirectory ? 'Listed in the directory' : profile.directoryVisibleConsent ? 'Publishing not yet complete' : 'Your profile is private'}</RText>
    <RText p={p} muted>{readiness.publishedServicesCount} published {readiness.publishedServicesCount === 1 ? 'service' : 'services'}. Visibility is separate from access to your patients.</RText>
    {readiness.missingRequirements?.length ? <RText p={p} size={13}>{readiness.missingRequirements.map(labelFor).join(' · ')}</RText> : null}
    <RButton p={p} secondary label="Edit professional profile" onPress={() => navigation.navigate('CaregiverProfileEditScreen')}/>
    <RButton p={p} busy={a.busy} label={profile.directoryVisibleConsent ? 'Hide my profile' : 'Allow directory visibility'} onPress={() => confirmAction(profile.directoryVisibleConsent ? 'Hide your profile?' : 'Allow public discovery?', profile.directoryVisibleConsent ? 'Families and patients will no longer find your profile or services. Your existing care relationships will remain.' : 'Your professional profile and published services may be shown to eligible patients and families. You can withdraw visibility at any time.', () => void a.run(() => marketplace.visibility({ directoryVisibleConsent: !profile.directoryVisibleConsent }), () => void q.reload()))}/>
    <RRow p={p} title="Weekly availability" icon="calendar-outline" onPress={() => navigation.navigate('CaregiverAvailabilityScreen')}/>
   </RCard>
   <RButton p={p} label="Create a service" icon="add-outline" onPress={() => navigation.navigate('CaregiverServiceEditorScreen', {})}/>
   {q.data?.services?.filter(s => !s.archivedAt).length === 0 ? <RCard p={p}><RText p={p} muted>No services yet. Start with a private draft.</RText></RCard> : null}
   {q.data?.services?.filter(s => !s.archivedAt).map(s => <RCard p={p} key={s.id}>
    <RText p={p} bold size={19}>{s.title || 'Untitled service'}</RText><RText p={p} color={p.accent} size={13}>{s.isPublished ? 'Published' : 'Private draft'} · {labelFor(s.publicationReviewStatus)}</RText>
    <RText p={p} muted>{[s.serviceCity, s.summary].filter(Boolean).join(' · ') || 'Add your service details'}</RText><RText p={p} bold>{rateLabel(s.rateType, s.rateAmountInr)}</RText>
    {!s.isPublished && s.missingPublishFields?.length ? <RText p={p} muted size={13}>To publish: {s.missingPublishFields.map(labelFor).join(', ')}</RText> : null}
    <RButton p={p} secondary label="Edit service" onPress={() => navigation.navigate('CaregiverServiceEditorScreen', { serviceId: s.id })}/>
    <RButton p={p} busy={a.busy} label={s.isPublished ? 'Unpublish' : 'Publish service'} onPress={() => { if (!s.isPublished && (!s.isReadyToPublish || !profile.directoryVisibleConsent)) {
                Alert.alert('Not ready to publish', 'Complete the required service fields and allow directory visibility before publishing.');
                return;
            } confirmAction(s.isPublished ? 'Unpublish service?' : 'Publish service?', s.isPublished ? 'The service will be hidden from discovery.' : 'Eligible patients and families will be able to see this service.', () => void a.run(() => marketplace.publishService(s.id, !s.isPublished), () => void q.reload())); }}/>
    <RButton p={p} danger busy={a.busy} label="Archive service" onPress={() => confirmAction('Archive service?', 'It will be removed from discovery and your active service list.', () => void a.run(() => marketplace.archiveService(s.id), () => void q.reload()), true)}/>
   </RCard>)}
  </> : null}
 </MarketPage>;
}
