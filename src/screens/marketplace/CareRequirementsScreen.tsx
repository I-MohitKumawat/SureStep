import React, { useCallback } from 'react';
import { Alert } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../../context/AuthContext';
import { useFamilyContext } from '../../context/FamilyContext';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import type { PatientStackParams } from '../../types/navigation.types';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, LoadState, useMarketRead, useMarketAction, useMarketPalette, confirmAction, labelFor, rateLabel } from './MarketplaceUI';
import { useAppTranslation } from '../../i18n';
type Stack = Pick<PatientStackParams, 'CareRequirementsScreen' | 'CareRequirementEditorScreen'>;
export function useRequirementScope(patientId?: string) { const { user } = useAuth(); const family = useFamilyContext(); const mode = usePatientCareMode(); const self = user?.role === 'PATIENT'; const familyMember = user?.role === 'FAMILY'; const familyAllowed = familyMember && !family.isLoading && !family.contextError && Boolean(family.activeCircle) && family.patients.some(p => p.id === patientId) && (family.isOwner || family.hasPermission('Search/Request Caregivers')); return { patientId: self ? user?.id : familyAllowed ? patientId : undefined, canManage: self ? mode.canFindCaregivers : familyAllowed, allowed: self || familyAllowed }; }
export function CareRequirementsScreen() {
    const nav = useNavigation<NativeStackNavigationProp<Stack, 'CareRequirementsScreen'>>();
    const route = useRoute<RouteProp<Stack, 'CareRequirementsScreen'>>();
    const p = useMarketPalette();
    const { t } = useAppTranslation(['marketplace', 'errors']);
    const scope = useRequirementScope(route.params?.patientId);
    const read = useCallback(() => scope.patientId ? marketplace.requirements(scope.patientId) : Promise.reject(new Error(t('errors:PATIENT_SCOPE_REQUIRED'))), [scope.patientId, t]);
    const q = useMarketRead(`requirements:${scope.patientId || 'none'}:${scope.canManage}`, read);
    const a = useMarketAction();
    const assisted = q.data?.mode === 'ASSISTED_READ_ONLY' && 'recruitmentStatus' in q.data ? q.data.recruitmentStatus : null;
    const mutate = (fn: () => Promise<unknown>) => void a.run(fn, () => void q.reload());
    return <MarketPage p={p} title={scope.canManage ? t('marketplace:requirements.myTitle') : t('marketplace:requirements.arrangementsTitle')} subtitle={scope.canManage ? t('marketplace:requirements.mySubtitle') : undefined} back={nav.goBack}>
 <LoadState p={p} {...q} retry={() => void q.reload()}/>
 {assisted ? <RCard p={p} tint><RText p={p} bold size={20}>{t('marketplace:requirements.yourCareTeam')}</RText><RText p={p}>{assisted.statusLabel}</RText></RCard> : null}
 {scope.canManage && scope.patientId && q.data && !assisted ? <><RButton p={p} icon="add-outline" label={t('marketplace:requirements.postWhatYouNeed')} onPress={() => nav.navigate('CareRequirementEditorScreen', { patientId: scope.patientId! })}/>{q.data.requirements.length === 0 ? <RCard p={p}><RText p={p} muted>{t('marketplace:requirements.empty')}</RText></RCard> : null}{q.data.requirements.map(r => <RCard p={p} key={r.id}><RText p={p} bold size={19}>{r.title || t('marketplace:requirements.untitled')}</RText><RText p={p} color={p.accent} size={13}>{labelFor(r.status)} · {labelFor(r.publicationReviewStatus)}</RText><RText p={p} muted>{[r.city, r.careSummary].filter(Boolean).join(' · ')}</RText><RText p={p} bold>{rateLabel(r.budgetType, r.budgetMaxInr, r.budgetMinInr)}</RText>{r.status === 'DRAFT' && r.missingPublishFields?.length ? <RText p={p} muted size={13}>{t('marketplace:requirements.toPublishPrefix', { fields: r.missingPublishFields.map(labelFor).join(', ') })}</RText> : null}{!['CLOSED', 'FILLED'].includes(r.status) ? <><RButton p={p} secondary label={t('marketplace:requirements.editBtn')} onPress={() => nav.navigate('CareRequirementEditorScreen', { patientId: scope.patientId!, requirementId: r.id })}/>{r.status === 'OPEN' ? <RButton p={p} busy={a.busy} secondary label={t('marketplace:requirements.pauseBtn')} onPress={() => confirmAction(t('marketplace:requirements.pauseTitle'), t('marketplace:requirements.pauseBody'), () => mutate(() => marketplace.pauseRequirement(r.id)))}/> : <RButton p={p} busy={a.busy} label={r.status === 'PAUSED' ? t('marketplace:requirements.republishBtn') : t('marketplace:requirements.publishBtn')} onPress={() => { if (!r.isReadyToPublish) {
        Alert.alert(t('marketplace:requirements.incompleteTitle'), t('marketplace:requirements.incompleteBody'));
        return;
    } confirmAction(t('marketplace:requirements.publishTitle'), t('marketplace:requirements.publishBody'), () => mutate(() => marketplace.publishRequirement(r.id))); }}/>}<RButton p={p} busy={a.busy} danger label={t('marketplace:requirements.closeBtn')} onPress={() => confirmAction(t('marketplace:requirements.closeTitle'), t('marketplace:requirements.closeBody'), () => mutate(() => marketplace.closeRequirement(r.id)), true)}/></> : null}</RCard>)}</> : null}
 </MarketPage>;
}
