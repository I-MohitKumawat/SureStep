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
export function useMarketPalette() { const { user } = useAuth(); return useRolePalette(user?.role === 'FAMILY' ? 'FAMILY' : user?.role === 'CAREGIVER' ? 'CAREGIVER' : 'PATIENT'); }
export function MarketPage({ p, title, subtitle, back, children }: {
    p: RolePalette;
    title: string;
    subtitle?: string;
    back: () => void;
    children: React.ReactNode;
}) {
    const scrollProps = useKeyboardScrollIntoView();
    return <ScreenContainer edges={['top', 'left', 'right']} style={{ paddingHorizontal: 0, paddingVertical: 0, backgroundColor: p.bg }}><KeyboardAwareScreenContainer applyBottomSafeArea><View className="px-4 pt-2 pb-3 gap-1"><Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} className="flex-row items-center self-start min-h-[44px] gap-2"><Ionicons name="chevron-back" color={p.accent} size={24}/><RText p={p} bold color={p.accent}>Back</RText></Pressable><RText p={p} bold size={26}>{title}</RText>{subtitle ? <RText p={p} muted>{subtitle}</RText> : null}</View><ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36, width: '100%', maxWidth: 760, alignSelf: 'center' }}>{children}</ScrollView></KeyboardAwareScreenContainer></ScreenContainer>;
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
}) { return loading ? <ActivityIndicator color={p.accent}/> : error ? <RCard p={p}><RText p={p} color={p.danger} bold>Unable to load</RText><RText p={p}>{error}</RText><RButton p={p} secondary label="Retry" onPress={retry}/></RCard> : null; }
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
                throw new Error('Unexpected response.');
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
            Alert.alert('Action unsuccessful', marketplaceError(e));
    }
    finally {
        lock.current = false;
        if (scope === current.current)
            setBusy(false);
    } } }; }
export function confirmAction(title: string, message: string, action: () => void, destructive = false) { Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Confirm', style: destructive ? 'destructive' : 'default', onPress: action }]); }
export const SCHEDULE_OPTIONS = [{ id: 'RECURRING', label: 'Recurring' }, { id: 'DATE_RANGE', label: 'Date range' }, { id: 'FLEXIBLE', label: 'Flexible' }, { id: 'ONE_TIME', label: 'One time' }] as const;
export const RATE_OPTIONS = [{ id: 'HOURLY', label: 'Per hour' }, { id: 'DAILY', label: 'Per day' }] as const;
export const DAY_OPTIONS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, i) => ({ id: String(i), label }));
export const labelFor = (v?: string | null) => v ? v.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()) : 'Not specified';
export const numberOrNull = (v: string, min = 1, max = 100000) => { if (!v.trim())
    return null; const n = Number(v); if (!Number.isFinite(n) || n < min || n > max)
    throw new Error(`Enter a number between ${min} and ${max}.`); return n; };
export const rateLabel = (type?: string | null, amount?: number | null, min?: number | null) => amount == null ? 'Rate not specified' : `₹${min != null && min !== amount ? `${min.toLocaleString('en-IN')}–` : ''}${amount.toLocaleString('en-IN')} / ${type === 'HOURLY' ? 'hour' : type === 'DAILY' ? 'day' : 'unit'}`;
