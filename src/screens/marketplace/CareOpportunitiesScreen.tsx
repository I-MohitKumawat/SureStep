import React, { useCallback, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { PROFESSIONAL_ROLE_OPTIONS, getTranslatedTaxonomyOptions } from '../../constants/careTaxonomy';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, Field, Choices, LoadState, useMarketRead, useMarketAction, useMarketPalette, getScheduleOptions, getRateOptions, rateLabel, labelFor, numberOrNull } from './MarketplaceUI';
import { useAppTranslation } from '../../i18n';
export function CareOpportunitiesScreen({ navigation }: NativeStackScreenProps<CaregiverStackParams, 'CareOpportunitiesScreen'>) {
    const p = useMarketPalette();
    const { t } = useAppTranslation(['marketplace', 'common']);
    const [saved, setSaved] = useState(false);
    const [city, setCity] = useState('');
    const [role, setRole] = useState<string[]>([]);
    const [schedule, setSchedule] = useState<string[]>([]);
    const [budgetType, setBudgetType] = useState<string[]>([]);
    const [minRate, setMinRate] = useState('');
    const [applied, setApplied] = useState<Record<string, unknown>>({});
    const [page, setPage] = useState(1);
    const [filterError, setFilterError] = useState<string | null>(null);
    const read = useCallback(() => marketplace.opportunities({ ...(!saved ? applied : {}), page, limit: 20 }, saved), [applied, page, saved]);
    const q = useMarketRead(`opportunities:${saved}:${page}:${JSON.stringify(applied)}`, read);
    const a = useMarketAction();
    return <MarketPage p={p} title={t('marketplace:opportunities.title')} subtitle={t('marketplace:opportunitiesExtra.subtitleNoApps')} back={navigation.goBack}>
 <Choices p={p} label={t('marketplace:opportunitiesExtra.browseLabel')} options={[{ id: 'all', label: t('marketplace:opportunitiesExtra.allOpportunities') }, { id: 'saved', label: t('marketplace:opportunitiesExtra.savedTab') }]} values={[saved ? 'saved' : 'all']} set={v => { if (v.length) {
        setSaved(v[0] === 'saved');
        setPage(1);
    } }}/>
 {!saved ? <RCard p={p}><Field p={p} label={t('marketplace:opportunitiesExtra.cityLabel')} value={city} set={setCity} placeholder={t('marketplace:servicesDiscovery.anyCityPlaceholder')}/><Choices p={p} label={t('marketplace:opportunitiesExtra.preferredRoleLabel')} options={getTranslatedTaxonomyOptions('roles', PROFESSIONAL_ROLE_OPTIONS)} values={role} set={setRole}/><Choices p={p} label={t('marketplace:opportunitiesExtra.scheduleLabel')} options={getScheduleOptions()} values={schedule} set={setSchedule}/><Choices p={p} label={t('marketplace:opportunitiesExtra.budgetUnitLabel')} options={getRateOptions()} values={budgetType} set={setBudgetType}/><Field p={p} label={t('marketplace:opportunitiesExtra.minRateLabel')} value={minRate} set={setMinRate} numeric/>{filterError ? <RText p={p} color={p.danger}>{filterError}</RText> : null}<RButton p={p} label={t('common:actions.search')} icon="search-outline" onPress={() => { try {
        const min = numberOrNull(minRate);
        if (min != null && !budgetType.length)
            throw new Error(t('marketplace:opportunitiesExtra.selectBudgetUnitError'));
        setApplied({ city: city.trim() || undefined, preferredRole: role[0], scheduleType: schedule[0], budgetType: budgetType[0], minRateInr: min ?? undefined });
        setPage(1);
        setFilterError(null);
    }
    catch (e) {
        setFilterError(e instanceof Error ? e.message : t('marketplace:servicesDiscovery.invalidFilterError'));
    } }}/></RCard> : null}
 <LoadState p={p} {...q} retry={() => void q.reload()}/>{q.data ? <><RText p={p} muted size={13}>{saved ? t('marketplace:opportunitiesExtra.savedCount', { count: q.data.pagination.total }) : t('marketplace:opportunitiesExtra.matchingCount', { count: q.data.pagination.total })}</RText>{q.data.opportunities.length === 0 ? <RCard p={p}><RText p={p} bold>{saved ? t('marketplace:opportunitiesExtra.emptySavedTitle') : t('marketplace:opportunitiesExtra.emptyMatchingTitle')}</RText><RText p={p} muted>{saved ? t('marketplace:opportunitiesExtra.emptySavedBody') : t('marketplace:opportunitiesExtra.emptyMatchingBody')}</RText><RButton p={p} secondary label={t('common:actions.refresh')} onPress={() => void q.reload()}/></RCard> : null}{q.data.opportunities.map(o => <RCard p={p} key={o.requirementId}><RText p={p} bold size={20}>{o.title}</RText><RText p={p} muted>{[o.generalArea, o.city].filter(Boolean).join(', ')} · {labelFor(o.scheduleType)}</RText><RText p={p} bold color={p.accent}>{rateLabel(o.budgetType, o.budgetMaxInr, o.budgetMinInr)}</RText><RText p={p}>{o.careSummary}</RText><RButton p={p} label={t('marketplace:opportunitiesExtra.viewDetails')} onPress={() => navigation.navigate('CareOpportunityDetailScreen', { requirementId: o.requirementId })}/><RButton p={p} secondary busy={a.busy} icon={o.isSaved || saved ? 'bookmark' : 'bookmark-outline'} label={o.isSaved || saved ? t('marketplace:opportunitiesExtra.removeBookmark') : t('marketplace:opportunitiesExtra.saveOpportunity')} onPress={() => void a.run(() => marketplace.bookmark(o.requirementId, !(o.isSaved || saved)), () => void q.reload())}/></RCard>)}{page > 1 ? <RButton p={p} secondary label={t('marketplace:servicesDiscovery.previousPage')} onPress={() => setPage(n => n - 1)}/> : null}{q.data.pagination.hasMore ? <RButton p={p} secondary label={t('marketplace:servicesDiscovery.nextPage')} onPress={() => setPage(n => n + 1)}/> : null}</> : null}</MarketPage>;
}
