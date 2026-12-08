import React, { useCallback, useState } from 'react';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { PatientStackParams } from '../../types/navigation.types';
import type { CaregiverServicePublicDTO, ServiceDiscoveryResult } from '../../types/marketplace.types';
import { marketplace } from '../../services/marketplaceService';
import { PROFESSIONAL_ROLE_OPTIONS, getTranslatedTaxonomyOptions, formatRoleLabel, formatCapabilityLabel, formatShiftLabel } from '../../constants/careTaxonomy';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { MarketPage, Field, Choices, LoadState, useMarketRead, useMarketPalette, rateLabel, numberOrNull, getRateOptions } from './MarketplaceUI';
import { useRequirementScope } from './CareRequirementsScreen';
import { ReportListing } from './CareOpportunityDetailScreen';
import { useAppTranslation } from '../../i18n';
type Stack = Pick<PatientStackParams, 'CareServicesDiscoveryScreen' | 'CaregiverProfileScreen'>;
function publicService(row: ServiceDiscoveryResult): ServiceDiscoveryResult {
    const s = row?.service;
    const c = row?.caregiver;
    if (!s || typeof s.serviceId !== 'string' || typeof s.caregiverId !== 'string' || typeof s.title !== 'string' || typeof s.summary !== 'string' || typeof s.serviceCity !== 'string' || !['HOURLY', 'DAILY'].includes(s.rateType) || typeof s.rateAmountInr !== 'number' || !Array.isArray(s.capabilities) || !Array.isArray(s.supportedShifts) || !c || typeof c.caregiverId !== 'string' || typeof c.name !== 'string')
        throw new Error('Unexpected published service response. Please update the marketplace API adapter.');
    return {
        service: s,
        caregiver: c,
        availabilitySlots: Array.isArray(row.availabilitySlots) ? row.availabilitySlots : [],
    };
}
export function CareServicesDiscoveryScreen() {
    const nav = useNavigation<NativeStackNavigationProp<Stack, 'CareServicesDiscoveryScreen'>>();
    const route = useRoute<RouteProp<Stack, 'CareServicesDiscoveryScreen'>>();
    const p = useMarketPalette();
    const { t } = useAppTranslation(['marketplace', 'common']);
    const scope = useRequirementScope(route.params?.targetPatientId);
    const [city, setCity] = useState('');
    const [role, setRole] = useState<string[]>([]);
    const [rateType, setRateType] = useState<string[]>([]);
    const [max, setMax] = useState('');
    const [filterError, setFilterError] = useState<string | null>(null);
    const [applied, setApplied] = useState<Record<string, unknown>>({});
    const [page, setPage] = useState(1);
    const read = useCallback(async () => { if (!scope.patientId || !scope.canManage)
        throw new Error(t('marketplace:servicesDiscovery.discoveryUnavailableError')); const result = await marketplace.discoverServices({ ...applied, targetPatientId: scope.patientId, page, limit: 15 }); if (!Array.isArray(result.services) || !result.pagination)
        throw new Error(t('marketplace:servicesDiscovery.unexpectedListError')); return { ...result, services: result.services.map(publicService) }; }, [scope.patientId, scope.canManage, applied, page, t]);
    const q = useMarketRead(`public-services:${scope.patientId}:${scope.canManage}:${page}:${JSON.stringify(applied)}`, read);
    return <MarketPage p={p} title={t('marketplace:servicesDiscovery.title')} subtitle={t('marketplace:servicesDiscovery.subtitle')} back={nav.goBack}>
 <RCard p={p}><Field p={p} label={t('marketplace:servicesDiscovery.serviceCityLabel')} value={city} set={setCity} placeholder={t('marketplace:servicesDiscovery.anyCityPlaceholder')}/><Choices p={p} label={t('marketplace:servicesDiscovery.professionalRoleLabel')} options={getTranslatedTaxonomyOptions('roles', PROFESSIONAL_ROLE_OPTIONS)} values={role} set={setRole}/><Choices p={p} label={t('marketplace:servicesDiscovery.rateUnitLabel')} options={getRateOptions()} values={rateType} set={setRateType}/><Field p={p} label={t('marketplace:servicesDiscovery.maxRateLabel')} numeric value={max} set={setMax}/>{filterError ? <RText p={p} color={p.danger}>{filterError}</RText> : null}<RButton p={p} label={t('marketplace:servicesDiscovery.searchServicesBtn')} icon="search-outline" onPress={() => { try {
        const n = numberOrNull(max);
        if (n != null && !rateType.length)
            throw new Error(t('marketplace:servicesDiscovery.rateUnitRequiredError'));
        setApplied({ city: city.trim() || undefined, role: role[0], maxHourlyRate: rateType[0] === 'HOURLY' ? n ?? undefined : undefined, maxDailyRate: rateType[0] === 'DAILY' ? n ?? undefined : undefined });
        setPage(1);
        setFilterError(null);
    }
    catch (e) {
        setFilterError(e instanceof Error ? e.message : t('marketplace:servicesDiscovery.invalidFilterError'));
    } }}/></RCard>
 <LoadState p={p} {...q} retry={() => void q.reload()}/>{q.data ? <><RText p={p} muted size={13}>{t('marketplace:servicesDiscovery.matchingCount', { count: q.data.pagination.total })}</RText>{!q.data.services.length ? <RCard p={p}><RText p={p} muted>{t('marketplace:servicesDiscovery.emptyServices')}</RText><RButton p={p} secondary label={t('common:actions.refresh')} onPress={() => void q.reload()}/></RCard> : null}{q.data.services.map(({ service: s, caregiver: c }) => <RCard p={p} key={s.serviceId}><RText p={p} bold size={20}>{s.title}</RText><RText p={p} muted>{c.name} · {t('marketplace:servicesDiscovery.yearsExpShort', { years: c.yearsOfExperience })}</RText><RText p={p} muted>{formatRoleLabel(s.serviceRole)} · {s.serviceCity}</RText><RText p={p} bold color={p.accent}>{rateLabel(s.rateType, s.rateAmountInr)}</RText>{s.secondaryRateType && s.secondaryRateAmountInr != null ? <RText p={p} muted>{rateLabel(s.secondaryRateType, s.secondaryRateAmountInr)}</RText> : null}<RText p={p}>{s.summary}</RText><RText p={p} muted size={13}>{s.capabilities.map(formatCapabilityLabel).join(' · ')}</RText><RText p={p} muted size={13}>{s.supportedShifts.map(formatShiftLabel).join(' · ')}</RText><RButton p={p} label={t('marketplace:servicesDiscovery.viewCaregiverBtn')} onPress={() => nav.navigate('CaregiverProfileScreen', { caregiverId: s.caregiverId, targetPatientId: scope.patientId, targetPatientName: route.params?.targetPatientName, source: 'DISCOVERY' })}/><ReportListing targetType="CAREGIVER_SERVICE" targetId={s.serviceId}/></RCard>)}{page > 1 ? <RButton p={p} secondary label={t('marketplace:servicesDiscovery.previousPage')} onPress={() => setPage(v => v - 1)}/> : null}{q.data.pagination.hasMore ? <RButton p={p} secondary label={t('marketplace:servicesDiscovery.nextPage')} onPress={() => setPage(v => v + 1)}/> : null}</> : null}</MarketPage>;
}
