import React, { useCallback, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listMyPendingJoinRequests, lookupCircleInvite, redeemCircleInvite } from '../../services/careCircleService';
import { useAuth } from '../../context/AuthContext';
import { useFamilyContext } from '../../context/FamilyContext';
import { CircleAvatar, CircleButton, CircleCard, CircleHeader, CircleState, CircleText, useCirclePalette } from '../../components/care-circle/CircleUI';
type Props = NativeStackScreenProps<any>;
export const JoinCareCircleScreen: React.FC<Props> = ({ navigation }) => {
  const p = useCirclePalette(); const insets = useSafeAreaInsets(); const { user, refreshUser } = useAuth(); const { reloadFamilyData } = useFamilyContext();
  const [code, setCode] = useState(''); const [preview, setPreview] = useState<Awaited<ReturnType<typeof lookupCircleInvite>> | null>(null); const [pendingCircleName, setPendingCircleName] = useState<string | null>(null); const [loadingPending, setLoadingPending] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [submitted, setSubmitted] = useState(false); const lock = useRef(false);
  const valid = /^\d{6}$/.test(code); const allowed = user?.role === 'FAMILY' || user?.role === 'CAREGIVER';
  useFocusEffect(useCallback(() => {
    let alive = true;
    if (!allowed) { setLoadingPending(false); return () => { alive = false; }; }
    setLoadingPending(true);
    void listMyPendingJoinRequests().then(list => {
      if (!alive) return;
      const first = list.find(r => r.status === 'PENDING');
      if (first) { setSubmitted(true); setPendingCircleName(first.circle_name || null); }
      else { setSubmitted(false); setPendingCircleName(null); }
    }).catch(() => { /* fallback to local state */ }).finally(() => { if (alive) setLoadingPending(false); });
    return () => { alive = false; };
  }, [allowed]));
  const check = async () => { if (!valid || !allowed || lock.current) return; lock.current = true; setBusy(true); setError(''); setPreview(null); try { const result = await lookupCircleInvite(code); if (!result.circleId || !result.circleName || !Number.isFinite(Date.parse(result.expiresAt)) || Date.parse(result.expiresAt) <= Date.now()) throw new Error('Invitation is unavailable or expired.'); setPreview(result); } catch (e: any) { setError(e?.response?.data?.error?.message || e?.message || 'Could not verify invitation.'); } finally { lock.current = false; setBusy(false); } };
  const join = async () => { if (!preview || !allowed || lock.current || submitted) return; if (Date.parse(preview.expiresAt) <= Date.now()) { setPreview(null); setError('Invitation expired. Ask for a new code.'); return; } lock.current = true; setBusy(true); setError(''); try { await redeemCircleInvite(code); setPendingCircleName(preview.circleName); setSubmitted(true); await refreshUser().catch(() => { }); if (user?.role === 'FAMILY') await reloadFamilyData().catch(() => { }); } catch (e: any) { setError(e?.response?.data?.error?.message || e?.message || 'Could not submit request.'); } finally { lock.current = false; setBusy(false); } };
  return <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ backgroundColor: p.bg }}><CircleHeader title="Join Care Circle" onBack={() => navigation.goBack()} /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 24 }}>{loadingPending ? <CircleState loading message="Checking pending invitations…" /> : <CircleCard><CircleAvatar icon={submitted ? 'checkmark-circle-outline' : 'people-outline'} /><CircleText kind="section">{submitted ? 'Request submitted' : 'Connect with a Care Circle'}</CircleText>{submitted ? <><CircleText>{pendingCircleName ? `Your request to join ${pendingCircleName} is awaiting approval. Patient access is not granted yet.` : 'Your request is awaiting approval. Patient access is not granted yet.'}</CircleText><CircleButton label="Done" onPress={() => navigation.goBack()} /></> : !allowed ? <CircleText>Use your patient Care Circle screen to choose your independence settings.</CircleText> : <><CircleText>Enter the six-digit invitation code from the circle organizer.</CircleText><CircleText kind="label">Invitation code</CircleText><TextInput accessibilityLabel="Six-digit invitation code" value={code} editable={!busy} onChangeText={v => { setCode(v.replace(/[^0-9]/g, '').slice(0, 6)); setPreview(null); setError(''); }} keyboardType="number-pad" autoCorrect={false} maxLength={6} placeholder="000000" placeholderTextColor={p.muted} className="font-inter-semibold text-[28px] rounded-[14px] border text-center py-[14px]" style={{ color: p.text, borderColor: p.border, backgroundColor: p.bg, letterSpacing: 5 }} />{error ? <CircleText kind="danger">{error}</CircleText> : null}{!preview ? <CircleButton label="Check code" disabled={!valid} busy={busy} onPress={() => void check()} /> : <View className="gap-[12px] rounded-[14px] p-[14px]" style={{ backgroundColor: p.soft }}><CircleText kind="accent">Invitation found</CircleText><CircleText kind="section">{preview.circleName}</CircleText>{preview.ownerName ? <CircleText>Organizer: {preview.ownerName}</CircleText> : null}<CircleText>Joining requires approval. Confirm that you recognize this circle.</CircleText><CircleButton label="Request to join" busy={busy} onPress={() => Alert.alert('Request to join?', `Send your request to ${preview.circleName}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Send request', onPress: () => void join() }])} /></View>}</>}</CircleCard>}</ScrollView></KeyboardAvoidingView>;
};
