import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import type { AvailabilitySlotInput, CaregiverAvailabilityDTO, AvailabilityStatus, CanonicalShift } from '../../types/marketplace.types';
import { SHIFT_OPTIONS } from '../../types/care.types';
import { AVAILABILITY_STATUS_OPTIONS, getTranslatedTaxonomyOptions } from '../../constants/careTaxonomy';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, Field, Choices, LoadState, useMarketRead, useMarketAction, useMarketPalette, getDayOptions } from './MarketplaceUI';
import { useAppTranslation } from '../../i18n';
type DraftSlot = {
    dayOfWeek: number | null;
    shiftCode: string | null;
    start: string;
    end: string;
    isActive: boolean;
};
function Form({ initial, back }: {
    initial: CaregiverAvailabilityDTO;
    back: () => void;
}) {
    const p = useMarketPalette();
    const { t } = useAppTranslation(['marketplace']);
    const a = useMarketAction();
    const dayOpts = getDayOptions();
    const shiftOpts = getTranslatedTaxonomyOptions('shifts', SHIFT_OPTIONS);
    const availOpts = getTranslatedTaxonomyOptions('availabilityStatuses', AVAILABILITY_STATUS_OPTIONS);
    const [status, setStatus] = useState<string[]>(initial.availabilityStatus ? [initial.availabilityStatus] : []);
    const [timezone, setTimezone] = useState(initial.scheduleTimezone);
    const [slots, setSlots] = useState<DraftSlot[]>(initial.slots.map(s => ({ dayOfWeek: s.dayOfWeek, shiftCode: s.shiftCode, start: s.startTimeLocal?.slice(0, 5) || '', end: s.endTimeLocal?.slice(0, 5) || '', isActive: s.isActive })));
    const update = (i: number, patch: Partial<DraftSlot>) => setSlots(old => old.map((s, j) => i === j ? { ...s, ...patch } : s));
    const save = () => void a.run(async () => { if (!timezone.trim())
        throw new Error(t('marketplace:caregiverServices.enterTimezoneError')); const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/; const input: AvailabilitySlotInput[] = slots.map(s => { if (s.dayOfWeek == null || !s.shiftCode)
        throw new Error(t('marketplace:caregiverServices.selectDayShiftError')); if (Boolean(s.start) !== Boolean(s.end) || s.start && (!time.test(s.start) || !time.test(s.end) || s.start === s.end))
        throw new Error(t('marketplace:caregiverServices.enterTimesError')); return { dayOfWeek: s.dayOfWeek, shiftCode: s.shiftCode as CanonicalShift, startTimeLocal: s.start || null, endTimeLocal: s.end || null, spansMidnight: Boolean(s.start && s.end && s.end < s.start), isActive: s.isActive }; }); await marketplace.saveAvailability({ availabilityStatus: (status[0] as AvailabilityStatus) || null, scheduleTimezone: timezone.trim(), slots: input }); }, back);
    return <><RCard p={p} tint><RText p={p} bold size={22}>{t('marketplace:caregiverServices.weeklyScheduleHeading')}</RText><RText p={p} muted>{slots.length===0?t('marketplace:caregiverServices.noSlotsAdded'):t('marketplace:caregiverServices.activeSlotsSummary',{active:slots.filter(s=>s.isActive).length,total:slots.length})}</RText><RText p={p} muted size={13}>{t('marketplace:caregiverServices.availabilityDesc')}</RText></RCard><RCard p={p}><Choices p={p} label={t('marketplace:caregiverServices.availabilityStatusLabel')} options={availOpts} values={status} set={setStatus}/><Field p={p} label={t('marketplace:requirements.fieldTimezone')} value={timezone} set={setTimezone} placeholder="Asia/Kolkata"/><RText p={p} muted size={13}>{t('marketplace:caregiverServices.availabilityDisclaimer')}</RText></RCard>{slots.map((s, i) => <RCard p={p} key={i}><RText p={p} bold>{dayOpts.find(o=>o.id===String(s.dayOfWeek))?.label || t('marketplace:caregiverServices.newSlotTitle',{index:i+1})}</RText><Choices p={p} label={t('marketplace:caregiverServices.dayLabel')} options={dayOpts} values={s.dayOfWeek == null ? [] : [String(s.dayOfWeek)]} set={v => update(i, { dayOfWeek: v.length ? Number(v[0]) : null })}/><Choices p={p} label={t('marketplace:caregiverServices.shiftLabel')} options={shiftOpts} values={s.shiftCode ? [s.shiftCode] : []} set={v => update(i, { shiftCode: v[0] || null })}/><Field p={p} label={t('marketplace:caregiverServices.startTimeOptional')} value={s.start} set={v => update(i, { start: v })} placeholder="22:00"/><Field p={p} label={t('marketplace:caregiverServices.endTimeOptional')} value={s.end} set={v => update(i, { end: v })} placeholder="06:00"/>{s.start && s.end && s.end < s.start ? <RText p={p} muted size={13}>{t('marketplace:caregiverServices.overnightHint')}</RText> : null}<Choices p={p} label={t('marketplace:caregiverServices.slotStatusLabel')} options={[{ id: 'active', label: t('marketplace:caregiverServices.activeOpt') }, { id: 'inactive', label: t('marketplace:caregiverServices.inactiveOpt') }]} values={[s.isActive ? 'active' : 'inactive']} set={v => { if (v.length)
        update(i, { isActive: v[0] === 'active' }); }}/><RButton p={p} secondary label={t('marketplace:caregiverServices.removeSlotBtn')} onPress={() => setSlots(old => old.filter((_, j) => i !== j))}/></RCard>)}<RButton p={p} secondary icon="add-outline" label={t('marketplace:caregiverServices.addSlotBtn')} onPress={() => setSlots(old => [...old, { dayOfWeek: null, shiftCode: null, start: '', end: '', isActive: true }])}/><RButton p={p} busy={a.busy} label={t('marketplace:caregiverServices.saveAvailabilityBtn')} onPress={save}/></>;
}
export function CaregiverAvailabilityScreen({ navigation }: NativeStackScreenProps<CaregiverStackParams, 'CaregiverAvailabilityScreen'>) { const p = useMarketPalette(); const { t } = useAppTranslation(['marketplace']); const q = useMarketRead('availability', marketplace.availability); return <MarketPage p={p} title={t('marketplace:caregiverServices.availabilityTitle')} subtitle={t('marketplace:caregiverServices.availabilitySubtitle')} back={navigation.goBack}><LoadState p={p} {...q} retry={() => void q.reload()}/>{q.data ? <Form initial={q.data} back={navigation.goBack}/> : null}</MarketPage>; }
