import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { triggerSOS } from '../../../services/geofenceService';
import { getPatientProfile } from '../../../services/userService';
import { useAuth } from '../../../hooks/useAuth';
import { usePatientCareMode } from '../../../hooks/usePatientCareMode';
import { useTheme } from '../../../theme/ThemeContext';
import { resolveCountryEmergencyNumber, sanitizeDialablePhone } from '../../../utils/emergencyUtils';

interface HomeHeaderProps {
  patientId: string | null;
  showSettings?: boolean;
  onSettings?: () => void;
}
type Contact = { name: string; phone: string };
type DispatchState = 'idle' | 'sending' | 'sent' | 'unconfirmed';

// Remount emergency UI on an account change; never carry contact details across accounts.
export const HomeHeader: React.FC<HomeHeaderProps> = (props) => {
  const { user } = useAuth();
  return <EmergencyHeader key={`${user?.id ?? 'none'}:${props.patientId ?? 'none'}`} {...props} />;
};

function EmergencyHeader({ patientId, showSettings = false, onSettings }: HomeHeaderProps) {
  const { mode, colors } = useTheme();
  const { user, isOfflineMode, offlineEmergencyContact } = useAuth();
  const { hasActiveCareCircle } = usePatientCareMode();
  const dark = mode === 'dark';
  const ownPatient = Boolean(patientId && patientId === user?.id && user?.role === 'PATIENT');
  const canNotify = ownPatient && hasActiveCareCircle && !isOfflineMode;
  const red = dark ? '#FCA5A5' : '#B91C1C';
  const redTint = dark ? '#381D20' : '#FEF2F2';
  const accent = dark ? '#6EE7B7' : '#0E7A67';
  const tint = dark ? '#203E32' : '#E4F3EC';
  const [visible, setVisible] = useState(false);
  const [contact, setContact] = useState<Contact | null>(null);
  const [contactLoading, setContactLoading] = useState(false);
  const [contactNote, setContactNote] = useState<string | null>(null);
  const [dispatch, setDispatch] = useState<DispatchState>('idle');
  const [dialError, setDialError] = useState<string | null>(null);
  const [dialing, setDialing] = useState(false);
  const dispatchLock = useRef(false);
  const dialLock = useRef(false);
  const seq = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; seq.current++; }; }, []);

  // The existing utility estimates country; show the actual number, not a promise
  // that the phone is currently in that country. Never infer it from a contact.
  const { countryCode, emergencyNumber } = resolveCountryEmergencyNumber({ userPhone: user?.phone });
  const close = () => { seq.current++; setVisible(false); setContactLoading(false); };
  const open = () => {
    const request = ++seq.current;
    setVisible(true);
    if (!dispatchLock.current) setDispatch('idle');
    setDialError(null);
    setContactNote(null);
    const cachedPhone = ownPatient ? sanitizeDialablePhone(offlineEmergencyContact?.emergency_contact_phone) : null;
    const cached = cachedPhone ? { phone: cachedPhone, name: String(offlineEmergencyContact?.emergency_contact_name || '').trim() || 'emergency contact' } : null;
    setContact(cached);
    setContactLoading(ownPatient && !isOfflineMode);
    if (cached) setContactNote('Saved contact details');
    if (!ownPatient || !patientId || isOfflineMode) return;
    // Open the sheet immediately. A slow profile call must never block dialing.
    void (async () => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const response = await Promise.race([
          getPatientProfile(patientId),
          new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Contact lookup timed out')), 5000); }),
        ]);
        if (!alive.current || request !== seq.current) return;
        const profile = response?.data?.data?.profile ?? response?.data?.profile ?? response?.data?.data ?? response?.data;
        if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('Invalid profile');
        const phone = sanitizeDialablePhone(profile.emergency_contact_phone);
        setContact(phone ? { phone, name: String(profile.emergency_contact_name || '').trim() || 'emergency contact' } : null);
        setContactNote(null); // A removed contact must not survive a successful refresh.
      } catch (error: any) {
        if (!alive.current || request !== seq.current) return;
        const status = error?.response?.status;
        if (status === 401 || status === 403 || status === 404) { setContact(null); setContactNote(null); }
        else setContactNote(cached ? 'Saved contact · could not refresh' : 'Could not check your emergency contact.');
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
        if (alive.current && request === seq.current) setContactLoading(false);
      }
    })();
  };

  const dial = async (number: string) => {
    if (dialLock.current) return;
    dialLock.current = true;
    setDialing(true);
    setDialError(null);
    try { await Linking.openURL(`tel:${number}`); }
    catch { if (alive.current) setDialError(`Could not open the phone app. Dial ${number} manually or ask someone nearby for help.`); }
    finally { dialLock.current = false; if (alive.current) setDialing(false); }
  };

  const send = async () => {
    if (!canNotify || !patientId || dispatchLock.current || dispatch !== 'idle') return;
    dispatchLock.current = true;
    setDispatch('sending');
    try {
      const response = await triggerSOS(patientId);
      if (alive.current) setDispatch(response?.delivery?.emergency_notified === true ? 'sent' : 'unconfirmed');
    } catch { if (alive.current) setDispatch('unconfirmed'); }
    finally { dispatchLock.current = false; }
  };

  const action = (label: string, icon: React.ComponentProps<typeof Ionicons>['name'], onPress: () => void, kind: 'danger' | 'secondary' | 'neutral', disabled = false) => {
    const solid = kind === 'danger';
    const fg = solid ? '#FFFFFF' : kind === 'secondary' ? accent : colors.textPrimary;
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      className="min-h-[56px] rounded-[16px] flex-row items-center justify-center gap-3 px-4 py-3"
      style={{ backgroundColor: solid ? '#B91C1C' : kind === 'secondary' ? tint : colors.surface, borderWidth: kind === 'neutral' ? 1 : 0, borderColor: colors.borderSubtle, opacity: disabled ? 0.55 : 1 }}>
      <Ionicons name={icon} size={24} color={fg}/><Text className="font-inter-semibold text-[16px] leading-[23px] text-center shrink" style={{color: fg}}>{label}</Text>
    </Pressable>;
  };

  return <>
    <View className="flex-row flex-wrap items-center justify-between gap-2 pb-4 pt-2">
      <View className="flex-row items-center gap-2" style={{flexGrow:1,flexShrink:0,minWidth:150}}>
        <View className="h-11 w-11 rounded-[14px] items-center justify-center" style={{backgroundColor: dark ? tint : '#0E7A67'}}>
          <Ionicons name="pulse-outline" size={27} color={dark ? accent : '#FFFFFF'}/>
        </View>
        <Text className="font-inter-bold text-[22px] leading-[30px]" style={{color: dark ? '#F0FDF4' : '#124C3C'}}>SureStep</Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2" style={{flexShrink:1,justifyContent:'flex-end'}}>
        {showSettings && onSettings ? <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={onSettings} className="h-12 w-12 rounded-[14px] border items-center justify-center" style={{borderColor: colors.borderSubtle, backgroundColor: colors.surface}}><Ionicons name="settings-outline" size={24} color={accent}/></Pressable> : null}
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={canNotify ? 'Emergency SOS' : 'Get help'} accessibilityHint="Opens emergency assistance options" className="min-h-[48px] flex-row gap-1 items-center justify-center rounded-full border px-3 py-2" style={{backgroundColor: redTint, borderColor: dark ? '#642C30' : '#FECACA'}}>
          <Ionicons name="call-outline" size={20} color={red}/><Text className="font-inter-bold text-[15px]" style={{color: red}}>{canNotify ? 'SOS' : 'Get help'}</Text>
        </Pressable>
      </View>
    </View>
    <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{flex: 1, backgroundColor: 'rgba(0,0,0,0.56)', justifyContent: 'center', padding: 16}}>
        <View accessibilityViewIsModal style={{width: '100%', maxWidth: 440, maxHeight: '100%', alignSelf: 'center', backgroundColor: colors.surface, borderRadius: 24, overflow: 'hidden'}}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding: 20, gap: 16}}>
            <View className="items-center gap-3">
              <View className="h-[64px] w-[64px] rounded-full items-center justify-center" style={{backgroundColor: redTint}}><Ionicons name="call-outline" size={32} color={red}/></View>
              <Text accessibilityRole="header" className="font-inter-bold text-[25px] text-center" style={{color: colors.textPrimary}}>Do you need help?</Text>
              <Text className="font-inter-regular text-[15px] leading-[23px] text-center" style={{color: colors.textSecondary}}>{canNotify ? 'Call emergency services or send an alert to your Care Circle.' : isOfflineMode ? 'You are offline. Care Circle alerts are unavailable, but you can still open the phone dialer.' : 'You can call for help directly. Automatic alerts require an active Care Circle.'}</Text>
            </View>
            {action(`Call emergency services · ${emergencyNumber}`, 'call-outline', () => void dial(emergencyNumber), 'danger', dialing)}
            <Text className="font-inter-regular text-[13px] leading-[19px]" style={{color: colors.textSecondary}}>Suggested number for {countryCode === 'IN' ? 'India' : countryCode}. Check that it matches your current country. A call requires available phone service.</Text>
            {canNotify && dispatch === 'idle' && action('Alert my Care Circle', 'notifications-outline', () => void send(), 'secondary')}
            {dispatch !== 'idle' && <View accessibilityLiveRegion="polite" className="rounded-[14px] p-3 gap-2" style={{backgroundColor: dispatch === 'sent' ? tint : redTint}}>
              <View className="flex-row items-center gap-2">{dispatch === 'sending' ? <ActivityIndicator color={red}/> : <Ionicons name={dispatch === 'sent' ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={24} color={dispatch === 'sent' ? accent : red}/>}<Text className="flex-1 font-inter-semibold text-[16px]" style={{color: dispatch === 'sent' ? accent : red}}>{dispatch === 'sending' ? 'Sending alert…' : dispatch === 'sent' ? 'Care Circle alert sent' : 'Alert delivery not confirmed'}</Text></View>
              <Text className="font-inter-regular text-[14px] leading-[21px]" style={{color: colors.textPrimary}}>{dispatch === 'sending' ? 'You can still call for help now.' : dispatch === 'sent' ? 'The server reports a notification was sent. This does not confirm someone has seen it or is coming to help.' : 'Please call emergency services or your emergency contact directly.'}</Text>
            </View>}
            {contact && action(`Call ${contact.name}`, 'person-outline', () => void dial(contact.phone), 'neutral', dialing)}
            {contactLoading && <Text className="font-inter-regular text-[13px]" style={{color: colors.textSecondary}}>Checking your emergency contact…</Text>}
            {contactNote && <Text className="font-inter-regular text-[13px]" style={{color: colors.textSecondary}}>{contactNote}</Text>}
            {dialError && <Text accessibilityRole="alert" className="font-inter-medium text-[14px] leading-[21px]" style={{color: red}}>{dialError}</Text>}
          </ScrollView>
          <View className="px-5 py-3 border-t" style={{borderColor: colors.borderSubtle}}>
            {action(dispatch === 'idle' ? 'Cancel' : 'Close', 'close-outline', close, 'neutral')}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}
