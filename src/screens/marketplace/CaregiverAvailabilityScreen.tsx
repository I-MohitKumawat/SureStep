import React, { useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CaregiverStackParams } from '../../types/navigation.types';
import type { AvailabilitySlotInput, CaregiverAvailabilityDTO, AvailabilityStatus, CanonicalShift } from '../../types/marketplace.types';
import { SHIFT_OPTIONS } from '../../types/care.types';
import { AVAILABILITY_STATUS_OPTIONS } from '../../constants/careTaxonomy';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { marketplace } from '../../services/marketplaceService';
import { MarketPage, Field, Choices, LoadState, useMarketRead, useMarketAction, useMarketPalette, DAY_OPTIONS } from './MarketplaceUI';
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
    const a = useMarketAction();
    const [status, setStatus] = useState<string[]>(initial.availabilityStatus ? [initial.availabilityStatus] : []);
    const [timezone, setTimezone] = useState(initial.scheduleTimezone);
    const [slots, setSlots] = useState<DraftSlot[]>(initial.slots.map(s => ({ dayOfWeek: s.dayOfWeek, shiftCode: s.shiftCode, start: s.startTimeLocal?.slice(0, 5) || '', end: s.endTimeLocal?.slice(0, 5) || '', isActive: s.isActive })));
    const update = (i: number, patch: Partial<DraftSlot>) => setSlots(old => old.map((s, j) => i === j ? { ...s, ...patch } : s));
    const save = () => void a.run(async () => { if (!timezone.trim())
        throw new Error('Enter a timezone.'); const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/; const input: AvailabilitySlotInput[] = slots.map(s => { if (s.dayOfWeek == null || !s.shiftCode)
        throw new Error('Select a day and shift for every entry.'); if (Boolean(s.start) !== Boolean(s.end) || s.start && (!time.test(s.start) || !time.test(s.end) || s.start === s.end))
        throw new Error('Enter both times as HH:MM, with different start and end times.'); return { dayOfWeek: s.dayOfWeek, shiftCode: s.shiftCode as CanonicalShift, startTimeLocal: s.start || null, endTimeLocal: s.end || null, spansMidnight: Boolean(s.start && s.end && s.end < s.start), isActive: s.isActive }; }); await marketplace.saveAvailability({ availabilityStatus: (status[0] as AvailabilityStatus) || null, scheduleTimezone: timezone.trim(), slots: input }); }, back);
    return <><RCard p={p} tint><RText p={p} bold size={22}>Weekly schedule</RText><RText p={p} muted>{slots.length===0?'No time slots added':`${slots.filter(s=>s.isActive).length} active of ${slots.length} time slots`}</RText><RText p={p} muted size={13}>Choose the days and shifts you are available to work.</RText></RCard><RCard p={p}><Choices p={p} label="Availability status" options={AVAILABILITY_STATUS_OPTIONS} values={status} set={setStatus}/><Field p={p} label="Timezone" value={timezone} set={setTimezone} placeholder="Asia/Kolkata"/><RText p={p} muted size={13}>These are working preferences, not confirmed bookings. Pausing hides your directory profile.</RText></RCard>{slots.map((s, i) => <RCard p={p} key={i}><RText p={p} bold>{DAY_OPTIONS.find(o=>o.id===String(s.dayOfWeek))?.label || `New slot ${i + 1}`}</RText><Choices p={p} label="Day" options={DAY_OPTIONS} values={s.dayOfWeek == null ? [] : [String(s.dayOfWeek)]} set={v => update(i, { dayOfWeek: v.length ? Number(v[0]) : null })}/><Choices p={p} label="Shift" options={SHIFT_OPTIONS} values={s.shiftCode ? [s.shiftCode] : []} set={v => update(i, { shiftCode: v[0] || null })}/><Field p={p} label="Start time (optional)" value={s.start} set={v => update(i, { start: v })} placeholder="22:00"/><Field p={p} label="End time (optional)" value={s.end} set={v => update(i, { end: v })} placeholder="06:00"/>{s.start && s.end && s.end < s.start ? <RText p={p} muted size={13}>Ends the following day. Only overnight-capable shifts support this.</RText> : null}<Choices p={p} label="Slot status" options={[{ id: 'active', label: 'Active' }, { id: 'inactive', label: 'Inactive' }]} values={[s.isActive ? 'active' : 'inactive']} set={v => { if (v.length)
        update(i, { isActive: v[0] === 'active' }); }}/><RButton p={p} secondary label="Remove slot" onPress={() => setSlots(old => old.filter((_, j) => i !== j))}/></RCard>)}<RButton p={p} secondary icon="add-outline" label="Add availability slot" onPress={() => setSlots(old => [...old, { dayOfWeek: null, shiftCode: null, start: '', end: '', isActive: true }])}/><RButton p={p} busy={a.busy} label="Save availability" onPress={save}/></>;
}
export function CaregiverAvailabilityScreen({ navigation }: NativeStackScreenProps<CaregiverStackParams, 'CaregiverAvailabilityScreen'>) { const p = useMarketPalette(); const q = useMarketRead('availability', marketplace.availability); return <MarketPage p={p} title="Availability" subtitle="Set your weekly work preferences." back={navigation.goBack}><LoadState p={p} {...q} retry={() => void q.reload()}/>{q.data ? <Form initial={q.data} back={navigation.goBack}/> : null}</MarketPage>; }
