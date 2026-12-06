import React, { useCallback, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAuth } from '../../context/AuthContext';
import type { CaregiverStackParams } from '../../types/navigation.types';
import type { CaregiverServiceDTO, CaregiverServiceUpsertRequest, CanonicalProfessionalRole, CanonicalCapability, CanonicalShift, CareScheduleType, CareRateType } from '../../types/marketplace.types';
import { PROFESSIONAL_ROLE_OPTIONS, SPECIALIZATION_OPTIONS } from '../../constants/careTaxonomy';
import { CAPABILITY_OPTIONS, SHIFT_OPTIONS } from '../../types/care.types';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, Field, Choices, LoadState, useMarketRead, useMarketAction, useMarketPalette, SCHEDULE_OPTIONS, RATE_OPTIONS, numberOrNull } from './MarketplaceUI';
const empty = () => ({ title: '', summary: '', role: [] as string[], caps: [] as string[], specs: [] as string[], schedules: [] as string[], shifts: [] as string[], rate: [] as string[], amount: '', secondaryRate: [] as string[], secondaryAmount: '', city: '', radius: '' });
function Form({ initial, onSave, back }: {
    initial: CaregiverServiceDTO | null;
    onSave: (body: CaregiverServiceUpsertRequest) => Promise<unknown>;
    back: () => void;
}) {
    const p = useMarketPalette();
    const a = useMarketAction();
    const [d, set] = useState<ReturnType<typeof empty>>(() => initial ? { title: initial.title ?? '', summary: initial.summary ?? '', role: initial.serviceRole ? [initial.serviceRole] : [], caps: initial.capabilities ?? [], specs: initial.specializations ?? [], schedules: initial.scheduleTypes ?? [], shifts: initial.supportedShifts ?? [], rate: initial.rateType ? [initial.rateType] : [], amount: initial.rateAmountInr == null ? '' : String(initial.rateAmountInr), secondaryRate: initial.secondaryRateType ? [initial.secondaryRateType] : [], secondaryAmount: initial.secondaryRateAmountInr == null ? '' : String(initial.secondaryRateAmountInr), city: initial.serviceCity ?? '', radius: initial.serviceRadiusKm == null ? '' : String(initial.serviceRadiusKm) } : empty());
    const change = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => set(prev => ({ ...prev, [k]: v }));
    const save = () => void a.run(async () => { const amount = numberOrNull(d.amount); const second = numberOrNull(d.secondaryAmount); const radius = numberOrNull(d.radius, 1, 200); if (radius != null && !Number.isInteger(radius))
        throw new Error('Service radius must be a whole number.'); if (Boolean(d.rate.length) !== (amount != null) || Boolean(d.secondaryRate.length) !== (second != null))
        throw new Error('Select a rate unit and enter its amount, or clear both.'); if (d.rate[0] && d.rate[0] === d.secondaryRate[0])
        throw new Error('Primary and secondary rates must have different units.'); if (second != null && amount == null)
        throw new Error('Enter a primary rate first.'); const body: CaregiverServiceUpsertRequest = { title: d.title.trim() || null, summary: d.summary.trim() || null, serviceRole: (d.role[0] as CanonicalProfessionalRole) || null, capabilities: d.caps as CanonicalCapability[], specializations: d.specs, scheduleTypes: d.schedules as CareScheduleType[], supportedShifts: d.shifts as CanonicalShift[], rateType: (d.rate[0] as CareRateType) || null, rateAmountInr: amount, secondaryRateType: (d.secondaryRate[0] as CareRateType) || null, secondaryRateAmountInr: second, serviceCity: d.city.trim() || null, serviceRadiusKm: radius, ...(!initial ? { isPublished: false } : {}) }; await onSave(body); }, back);
    return <><RCard p={p}><RText p={p} bold size={19}>Service details</RText><Field p={p} label="Service title" value={d.title} set={v => change('title', v)} placeholder="e.g. Evening home care"/><Choices p={p} label="Professional role" options={PROFESSIONAL_ROLE_OPTIONS} values={d.role} set={v => change('role', v)}/><Field p={p} label="Description" value={d.summary} set={v => change('summary', v)} multiline placeholder="Describe the support you offer."/><RText p={p} muted size={12}>Do not include contact details, addresses or private patient information.</RText></RCard>
 <RCard p={p}><Choices p={p} label="Care capabilities" options={CAPABILITY_OPTIONS} values={d.caps} set={v => change('caps', v)} multiple/><Choices p={p} label="Specializations (optional)" options={SPECIALIZATION_OPTIONS} values={d.specs} set={v => change('specs', v)} multiple/></RCard>
 <RCard p={p}><Choices p={p} label="Schedule types" options={SCHEDULE_OPTIONS} values={d.schedules} set={v => change('schedules', v)} multiple/><Choices p={p} label="Supported shifts" options={SHIFT_OPTIONS} values={d.shifts} set={v => change('shifts', v)} multiple/></RCard>
 <RCard p={p}><RText p={p} bold size={19}>Pricing</RText><Choices p={p} label="Primary rate unit" options={RATE_OPTIONS} values={d.rate} set={v => change('rate', v)}/><Field p={p} label="Rate (₹)" value={d.amount} set={v => change('amount', v)} numeric/><Choices p={p} label="Secondary rate unit (optional)" options={RATE_OPTIONS} values={d.secondaryRate} set={v => change('secondaryRate', v)}/><Field p={p} label="Secondary rate (₹)" value={d.secondaryAmount} set={v => change('secondaryAmount', v)} numeric/></RCard>
 <RCard p={p}><RText p={p} bold size={19}>Service area</RText><Field p={p} label="City" value={d.city} set={v => change('city', v)} placeholder="City only"/><Field p={p} label="Radius (km)" value={d.radius} set={v => change('radius', v)} numeric/></RCard>
 <RText p={p} muted size={13}>{initial?.isPublished ? 'This service is published. Saved changes may be publicly visible.' : 'Your draft stays private until you explicitly publish it from My services.'}</RText><RButton p={p} busy={a.busy} label={initial?.isPublished ? 'Save published changes' : 'Save draft'} onPress={save}/></>;
}
export function CaregiverServiceEditorScreen({ navigation, route }: NativeStackScreenProps<CaregiverStackParams, 'CaregiverServiceEditorScreen'>) { const p = useMarketPalette(); const { user } = useAuth(); const id = route.params?.serviceId; const read = useCallback(async (): Promise<CaregiverServiceDTO | {
    newDraft: true;
}> => id ? marketplace.service(id) : { newDraft: true }, [id]); const q = useMarketRead(`service-editor:${id || 'new'}`, read); return <MarketPage p={p} title={id ? 'Edit service' : 'New service'} back={navigation.goBack}><LoadState p={p} {...q} retry={() => void q.reload()}/>{q.data ? <Form key={`${user?.id}:${id || 'new'}`} initial={'newDraft' in q.data ? null : q.data} onSave={body => marketplace.saveService(body, id)} back={navigation.goBack}/> : null}</MarketPage>; }
