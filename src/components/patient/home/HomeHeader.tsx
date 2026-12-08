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
import { useAppTranslation } from '../../../i18n';
import { getIndicSafeTextStyle } from '../../../i18n/typography';

interface HomeHeaderProps {
  patientId: string | null;
  showSettings?: boolean;
  onSettings?: () => void;
}
type Contact = { name: string; phone: string };
type DispatchState = 'idle' | 'sending' | 'confirmed' | 'push_accepted' | 'in_app_only' | 'unconfirmed';

// Remount emergency UI on an account change; never carry contact details across accounts.
export const HomeHeader: React.FC<HomeHeaderProps> = (props) => {
  const { user } = useAuth();
  return <EmergencyHeader key={`${user?.id ?? 'none'}:${props.patientId ?? 'none'}`} {...props} />;
};

function EmergencyHeader({ patientId, showSettings = false, onSettings }: HomeHeaderProps) {
  const { mode, colors } = useTheme();
  const { user, isOfflineMode, offlineEmergencyContact } = useAuth();
  const { hasActiveCareCircle } = usePatientCareMode();
  const { t } = useAppTranslation(['safety', 'patient', 'common', 'errors']);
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
    const cached = cachedPhone ? { phone: cachedPhone, name: String(offlineEmergencyContact?.emergency_contact_name || '').trim() || t('patient:personal.emergencyContact') } : null;
    setContact(cached);
    setContactLoading(ownPatient && !isOfflineMode);
    if (cached) setContactNote(t('patient:home.offlineCachedMsg', { time: '' }).trim());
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
        setContact(phone ? { phone, name: String(profile.emergency_contact_name || '').trim() || t('patient:personal.emergencyContact') } : null);
        setContactNote(null); // A removed contact must not survive a successful refresh.
      } catch (error: any) {
        if (!alive.current || request !== seq.current) return;
        const status = error?.response?.status;
        if (status === 401 || status === 403 || status === 404) { setContact(null); setContactNote(null); }
        else setContactNote(cached ? t('common:account.connectingOfflineAvail') : t('errors:GENERIC'));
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
    catch { if (alive.current) setDialError(t('common:account.dialerFailed', { target: number })); }
    finally { dialLock.current = false; if (alive.current) setDialing(false); }
  };

  const send = async () => {
    if (!canNotify || !patientId || dispatchLock.current || dispatch !== 'idle') return;
    dispatchLock.current = true;
    setDispatch('sending');
    try {
      const response = await triggerSOS(patientId);
      if (alive.current) {
        const d = response?.delivery;
        if (d?.confirmed_delivery === true && response?.delivery?.emergency_notified === true) {
          setDispatch('confirmed');
        } else if (d?.push_provider_accepted === true && response?.delivery?.emergency_notified === true) {
          setDispatch('push_accepted');
        } else if (
          response?.delivery?.emergency_notified === true &&
          (d?.in_app_notifications_created ?? d?.notifications_sent ?? 0) > 0
        ) {
          setDispatch('in_app_only');
        } else {
          setDispatch('unconfirmed');
        }
      }
    } catch { if (alive.current) setDispatch('unconfirmed'); }
    finally { dispatchLock.current = false; }
  };

  const action = (label: string, icon: React.ComponentProps<typeof Ionicons>['name'], onPress: () => void, kind: 'danger' | 'secondary' | 'neutral', disabled = false) => {
    const solid = kind === 'danger';
    const fg = solid ? '#FFFFFF' : kind === 'secondary' ? accent : colors.textPrimary;
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      className="min-h-[56px] rounded-[16px] flex-row items-center justify-center gap-3 px-4 py-3"
      style={{ backgroundColor: solid ? '#B91C1C' : kind === 'secondary' ? tint : colors.surface, borderWidth: kind === 'neutral' ? 1 : 0, borderColor: colors.borderSubtle, opacity: disabled ? 0.55 : 1 }}>
      <Ionicons name={icon} size={24} color={fg}/><Text className="font-inter-semibold text-[16px] text-center shrink" style={[{color: fg}, getIndicSafeTextStyle(16, { latinRatio: 1.4 })]}>{label}</Text>
    </Pressable>;
  };

  return <>
    <View className="flex-row flex-wrap items-center justify-between gap-2 pb-4 pt-2">
      <View className="flex-row items-center gap-2" style={{flexGrow:1,flexShrink:0,minWidth:150}}>
        <View className="h-11 w-11 rounded-[14px] items-center justify-center" style={{backgroundColor: dark ? tint : '#0E7A67'}}>
          <Ionicons name="pulse-outline" size={27} color={dark ? accent : '#FFFFFF'}/>
        </View>
        <Text className="font-inter-bold text-[22px] leading-[30px]" style={{color: dark ? '#F0FDF4' : '#124C3C'}}>{t('common:appName')}</Text>
      </View>
      <View className="flex-row flex-wrap items-center gap-2" style={{flexShrink:1,justifyContent:'flex-end'}}>
        {showSettings && onSettings ? <Pressable accessibilityRole="button" accessibilityLabel={t('patient:settings.title')} onPress={onSettings} className="h-12 w-12 rounded-[14px] border items-center justify-center" style={{borderColor: colors.borderSubtle, backgroundColor: colors.surface}}><Ionicons name="settings-outline" size={24} color={accent}/></Pressable> : null}
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={canNotify ? t('safety:sos.buttonLabel') : t('patient:home.getHelp')} className="min-h-[48px] flex-row gap-1 items-center justify-center rounded-full border px-3 py-2" style={{backgroundColor: redTint, borderColor: dark ? '#642C30' : '#FECACA'}}>
          <Ionicons name="call-outline" size={20} color={red}/><Text className="font-inter-bold text-[15px]" style={[{color: red}, getIndicSafeTextStyle(15)]}>{canNotify ? t('patient:home.sosLabel') : t('patient:home.getHelp')}</Text>
        </Pressable>
      </View>
    </View>
    <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
      <SafeAreaView style={{flex: 1, backgroundColor: 'rgba(0,0,0,0.56)', justifyContent: 'center', padding: 16}}>
        <View accessibilityViewIsModal style={{width: '100%', maxWidth: 440, maxHeight: '100%', alignSelf: 'center', backgroundColor: colors.surface, borderRadius: 24, overflow: 'hidden'}}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding: 20, gap: 16}}>
            <View className="items-center gap-3">
              <View className="h-[64px] w-[64px] rounded-full items-center justify-center" style={{backgroundColor: redTint}}><Ionicons name="call-outline" size={32} color={red}/></View>
              <Text accessibilityRole="header" className="font-inter-bold text-[25px] text-center" style={[{color: colors.textPrimary}, getIndicSafeTextStyle(25, { latinRatio: 1.32 })]}>{t('patient:home.sosModalTitle')}</Text>
              <Text className="font-inter-regular text-[15px] text-center" style={[{color: colors.textSecondary}, getIndicSafeTextStyle(15, { latinRatio: 1.48 })]}>{canNotify ? t('patient:home.sosModalBody') : isOfflineMode ? t('safety:sos.deliveryStates.FAILED_OFFLINE') : t('safety:sos.confirmBody')}</Text>
            </View>
            {action(`${t('safety:sos.fallbackDial')} · ${emergencyNumber}`, 'call-outline', () => void dial(emergencyNumber), 'danger', dialing)}
            {canNotify && dispatch === 'idle' && action(t('patient:home.sendSos'), 'notifications-outline', () => void send(), 'secondary')}
            {dispatch !== 'idle' && <View accessibilityLiveRegion="polite" className="rounded-[14px] p-3 gap-2" style={{backgroundColor: dispatch === 'confirmed' || dispatch === 'push_accepted' || dispatch === 'in_app_only' ? tint : redTint}}>
              <View className="flex-row items-center gap-2">
                {dispatch === 'sending' ? <ActivityIndicator color={red}/> : <Ionicons name={dispatch === 'confirmed' || dispatch === 'push_accepted' ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={24} color={dispatch === 'confirmed' || dispatch === 'push_accepted' ? accent : dispatch === 'in_app_only' ? colors.textPrimary : red}/>}
                <Text className="flex-1 font-inter-semibold text-[16px]" style={[{color: dispatch === 'confirmed' || dispatch === 'push_accepted' ? accent : dispatch === 'in_app_only' ? colors.textPrimary : red}, getIndicSafeTextStyle(16, { latinRatio: 1.42 })]}>
                  {dispatch === 'sending'
                    ? t('safety:sos.sending')
                    : dispatch === 'confirmed'
                      ? t('safety:sos.sentTitle')
                      : dispatch === 'push_accepted'
                        ? t('safety:sos.deliveryStates.PUSH_ACCEPTED')
                        : dispatch === 'in_app_only'
                          ? t('safety:sos.deliveryStates.NOTIFIED_IN_APP')
                          : t('safety:sos.deliveryStates.PARTIAL')}
                </Text>
              </View>
              <Text className="font-inter-regular text-[14px]" style={[{color: colors.textPrimary}, getIndicSafeTextStyle(14, { latinRatio: 1.48 })]}>
                {dispatch === 'sending'
                  ? t('safety:sos.deliveryStates.CREATED')
                  : dispatch === 'confirmed'
                    ? t('safety:sos.deliveryStates.NOTIFIED_IN_APP')
                    : dispatch === 'push_accepted'
                      ? t('safety:sos.deliveryStates.PUSH_ACCEPTED')
                      : dispatch === 'in_app_only'
                        ? t('safety:sos.deliveryStates.PARTIAL')
                        : t('safety:sos.deliveryStates.FAILED_OFFLINE')}
              </Text>
            </View>}
            {contact && action(t('safety:sos.callEmergency', { name: contact.name }), 'person-outline', () => void dial(contact.phone), 'neutral', dialing)}
            {contactLoading && <Text className="font-inter-regular text-[13px]" style={[{color: colors.textSecondary}, getIndicSafeTextStyle(13)]}>{t('common:loading')}</Text>}
            {contactNote && <Text className="font-inter-regular text-[13px]" style={[{color: colors.textSecondary}, getIndicSafeTextStyle(13)]}>{contactNote}</Text>}
            {dialError && <Text accessibilityRole="alert" className="font-inter-medium text-[14px]" style={[{color: red}, getIndicSafeTextStyle(14)]}>{dialError}</Text>}
          </ScrollView>
          <View className="px-5 py-3 border-t" style={{borderColor: colors.borderSubtle}}>
            {action(dispatch === 'idle' ? t('common:actions.cancel') : t('common:actions.close'), 'close-outline', close, 'neutral')}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}
