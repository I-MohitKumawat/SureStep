import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../../components/shared/KeyboardAwareContainer';
import { RButton, RCard, RText } from '../../components/ui/RoleUI';
import { useRolePalette, type RolePalette } from '../../theme/rolePalette';
import { marketplaceError } from '../../services/marketplaceService';
import { i18n, useAppTranslation } from '../../i18n';
import { formatLocalizedCurrencyInr } from '../../i18n/formatting';
export function useMarketPalette() { const { user } = useAuth(); return useRolePalette(user?.role === 'FAMILY' ? 'FAMILY' : user?.role === 'CAREGIVER' ? 'CAREGIVER' : 'PATIENT'); }
export function MarketPage({ p, title, subtitle, back, children }: {
    p: RolePalette;
    title: string;
    subtitle?: string;
    back: () => void;
    children: React.ReactNode;
}) {
    const { t } = useAppTranslation(['common']);
    const scrollProps = useKeyboardScrollIntoView();
    return <ScreenContainer edges={['top', 'left', 'right']} style={{ paddingHorizontal: 0, paddingVertical: 0, backgroundColor: p.bg }}><KeyboardAwareScreenContainer applyBottomSafeArea><View className="px-4 pt-2 pb-3 gap-1"><Pressable accessibilityRole="button" accessibilityLabel={t('common:actions.back')} onPress={back} className="flex-row items-center self-start min-h-[44px] gap-2"><Ionicons name="chevron-back" color={p.accent} size={24}/><RText p={p} bold color={p.accent}>{t('common:actions.back')}</RText></Pressable><RText p={p} bold size={26}>{title}</RText>{subtitle ? <RText p={p} muted>{subtitle}</RText> : null}</View><ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36, width: '100%', maxWidth: 760, alignSelf: 'center' }}>{children}</ScrollView></KeyboardAwareScreenContainer></ScreenContainer>;
}
export function Field({ p, label, value, set, placeholder, multiline = false, numeric = false }: {
    p: RolePalette;
    label: string;
    value: string;
    set: (v: string) => void;
    placeholder?: string;
    multiline?: boolean;
    numeric?: boolean;
}) { return <View className="gap-1"><RText p={p} bold size={14}>{label}</RText><TextInput accessibilityLabel={label} value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={p.muted} multiline={multiline} keyboardType={numeric ? 'decimal-pad' : 'default'} className="rounded-xl border px-3 py-3 font-inter-regular" style={{ minHeight: multiline ? 100 : 48, textAlignVertical: multiline ? 'top' : 'center', backgroundColor: p.surface, borderColor: p.border, color: p.ink, fontSize: 15 }}/></View>; }
export function Choices({ p, label, options, values, set, multiple = false }: {
    p: RolePalette;
    label: string;
    options: ReadonlyArray<{
        id: string;
        label: string;
    }>;
    values: string[];
    set: (v: string[]) => void;
    multiple?: boolean;
}) { return <View className="gap-2"><RText p={p} bold size={14}>{label}</RText><View className="flex-row flex-wrap gap-2">{options.map(o => { const on = values.includes(o.id); return <Pressable key={o.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => set(multiple ? (on ? values.filter(v => v !== o.id) : [...values, o.id]) : on ? [] : [o.id])} className="rounded-xl border px-3 py-3" style={{ backgroundColor: on ? p.soft : p.surface, borderColor: on ? p.accent : p.border }}><RText p={p} bold={on} size={13} color={on ? p.accent : p.ink}>{o.label}</RText></Pressable>; })}</View></View>; }
export function LoadState({ p, loading, error, retry }: {
    p: RolePalette;
    loading: boolean;
    error: string | null;
    retry: () => void;
}) { const { t } = useAppTranslation(['marketplace', 'common']); return loading ? <ActivityIndicator color={p.accent}/> : error ? <RCard p={p}><RText p={p} color={p.danger} bold>{t('marketplace:ui.unableToLoad')}</RText><RText p={p}>{error}</RText><RButton p={p} secondary label={t('common:actions.retry')} onPress={retry}/></RCard> : null; }
// The screen key includes account and resource scope. Clear data on blur/reload and reject late results.
export function useMarketRead<T>(key: string, read: () => Promise<T>) {
    const { user, firebaseUser } = useAuth();
    const scope = `${user?.id || ''}:${firebaseUser?.uid || ''}:${key}`;
    const [state, setState] = useState<{
        scope: string;
        data: T | null;
        loading: boolean;
        error: string | null;
    }>({ scope, data: null, loading: true, error: null });
    const sequence = useRef(0);
    const focused = useRef(false);
    const current = useRef(scope);
    current.current = scope;
    const readRef = useRef(read);
    readRef.current = read;
    const stateRef = useRef(state);
    stateRef.current = state;
    const reload = useCallback(async () => { if (!focused.current)
        return; const token = ++sequence.current; const hasDataForScope = stateRef.current.scope === scope && stateRef.current.data != null; setState((prev) => hasDataForScope ? { ...prev, loading: false, error: null } : { scope, data: null, loading: true, error: null }); try {
        const data = await readRef.current();
        if (token === sequence.current && focused.current && current.current === scope) {
            if (data == null)
                throw new Error(String(i18n.t('marketplace:ui.unexpectedResponse')));
            setState({ scope, data, loading: false, error: null });
        }
    }
    catch (e) {
        if (token === sequence.current && focused.current && current.current === scope)
            setState({ scope, data: null, loading: false, error: marketplaceError(e) });
    } }, [scope]);
    useFocusEffect(useCallback(() => { focused.current = true; void reload(); return () => { focused.current = false; sequence.current++; }; }, [reload]));
    return { ...(state.scope === scope ? state : { scope, data: null, loading: true, error: null }), reload };
}
export function useMarketAction() { const { user, firebaseUser } = useAuth(); const scope = `${user?.id || ''}:${firebaseUser?.uid || ''}`; const current = useRef(scope); current.current = scope; const lock = useRef(false); const [busy, setBusy] = useState(false); const live = useRef(false); useFocusEffect(useCallback(() => { live.current = true; return () => { live.current = false; }; }, [])); return { busy, run: async (action: () => Promise<unknown>, done?: () => void) => { if (lock.current || !user?.id || !live.current || scope !== current.current)
        return; lock.current = true; setBusy(true); try {
        await action();
        if (live.current && scope === current.current)
            done?.();
    }
    catch (e) {
        if (live.current && scope === current.current)
            Alert.alert(String(i18n.t('marketplace:ui.actionUnsuccessful')), marketplaceError(e));
    }
    finally {
        lock.current = false;
        if (scope === current.current)
            setBusy(false);
    } } }; }
export function confirmAction(title: string, message: string, action: () => void, destructive = false) { Alert.alert(title, message, [{ text: String(i18n.t('common:actions.cancel')), style: 'cancel' }, { text: String(i18n.t('common:actions.confirm')), style: destructive ? 'destructive' : 'default', onPress: action }]); }
export const SCHEDULE_OPTIONS = [{ id: 'RECURRING', label: 'Recurring' }, { id: 'DATE_RANGE', label: 'Date range' }, { id: 'FLEXIBLE', label: 'Flexible' }, { id: 'ONE_TIME', label: 'One time' }] as const;
export const RATE_OPTIONS = [{ id: 'HOURLY', label: 'Per hour' }, { id: 'DAILY', label: 'Per day' }] as const;
export const DAY_OPTIONS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, i) => ({ id: String(i), label }));
export function getScheduleOptions() { return SCHEDULE_OPTIONS.map(o => ({ id: o.id, label: String(i18n.t(`marketplace:ui.schedules.${o.id}` as any, { defaultValue: o.label })) })); }
export function getRateOptions() { return RATE_OPTIONS.map(o => ({ id: o.id, label: String(i18n.t(`marketplace:ui.rates.${o.id}` as any, { defaultValue: o.label })) })); }
export function getDayOptions() { return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((k, i) => ({ id: String(i), label: String(i18n.t(`common:time.days.${k}` as any)) })); }
export const labelFor = (v?: string | null) => {
    if (!v) return String(i18n.t('marketplace:ui.notSpecified'));
    const sch = (i18n.t(`marketplace:ui.schedules.${v}` as any, { defaultValue: '' }) as unknown as string);
    if (sch) return sch;
    const reqSt = (i18n.t(`marketplace:requests.status.${v}` as any, { defaultValue: '' }) as unknown as string);
    if (reqSt) return reqSt;
    const ccSt = (i18n.t(`careCircle:statuses.${v}` as any, { defaultValue: '' }) as unknown as string);
    if (ccSt) return ccSt;
    const avSt = (i18n.t(`marketplace:taxonomy.availabilityStatuses.${v}` as any, { defaultValue: '' }) as unknown as string);
    if (avSt) return avSt;
    return v.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
};
export const numberOrNull = (v: string, min = 1, max = 100000) => { if (!v.trim())
    return null; const n = Number(v); if (!Number.isFinite(n) || n < min || n > max)
    throw new Error(String(i18n.t('marketplace:ui.numberRangeError', { min, max }))); return n; };
export const rateLabel = (type?: string | null, amount?: number | null, min?: number | null) => {
    if (amount == null) return String(i18n.t('marketplace:ui.rateNotSpecified'));
    const unit = type === 'HOURLY' ? String(i18n.t('marketplace:ui.rateHourUnit')) : type === 'DAILY' ? String(i18n.t('marketplace:ui.rateDayUnit')) : String(i18n.t('marketplace:ui.rateDefaultUnit'));
    const minStr = min != null && min !== amount ? `${formatLocalizedCurrencyInr(min)}–` : '';
    const maxStr = min != null && min !== amount ? String(amount.toLocaleString('en-IN')) : formatLocalizedCurrencyInr(amount);
    return `${minStr}${maxStr} / ${unit}`;
};
