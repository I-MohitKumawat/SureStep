import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import {
  fetchNotificationSettings,
  updateNotificationSettings,
  type NotificationSettings,
} from '../../services/notificationService';
import {
  UHeader,
  UCard,
  UT,
  UChoices,
  UButton,
  UNotice,
  ULoading,
  useUpdatesPalette,
} from '../../components/notifications/UpdatesUI';
import { useAppTranslation } from '../../i18n';

const digest = [
  { value: 'NONE', label: 'None' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
] as const;

const critical = [
  { value: 'ALL', label: 'All urgent' },
  { value: 'SOS_ONLY', label: 'SOS only' },
  { value: 'NONE', label: 'None' },
] as const;

const caregiverCategories = [
  { value: 'GEOFENCE', label: 'Safe Zone alerts' },
  { value: 'SOS', label: 'SOS alerts' },
  { value: 'OFFLINE', label: 'Offline updates' },
  { value: 'ROUTINE', label: 'Routine updates' },
] as const;

const channelCategories = [
  {
    key: 'safety_alerts_enabled' as const,
    label: 'Safety alerts',
    detail: 'SOS emergencies, Safe Zone alerts, and device safety warnings.',
  },
  {
    key: 'routine_reminders_enabled' as const,
    label: 'Routine reminders',
    detail: 'Scheduled routines, medication reminders, and overdue alerts.',
  },
  {
    key: 'care_circle_updates_enabled' as const,
    label: 'Care Circle updates',
    detail: 'Circle membership, permissions, shared memories, and care requests.',
  },
  {
    key: 'general_updates_enabled' as const,
    label: 'General updates',
    detail: 'General account updates and Care Circle activity.',
  },
];

type Patch = Partial<Omit<NotificationSettings, 'user_id' | 'role'>>;

export const NotificationSettingsScreen: React.FC = () => {
  const p = useUpdatesPalette();
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const { t } = useAppTranslation(['notifications', 'common', 'safety', 'errors']);
  const { checkNotificationPermissions, requestNotificationPermissions } = useNotifications();

  const digestOptions = [
    { value: 'NONE', label: t('common:actions.skip', { defaultValue: 'None' }) },
    { value: 'DAILY', label: t('routines:frequencies.DAILY') },
    { value: 'WEEKLY', label: t('routines:frequencies.WEEKLY') },
  ] as const;

  const criticalOptions = [
    { value: 'ALL', label: t('common:actions.viewAll') },
    { value: 'SOS_ONLY', label: t('safety:alerts.types.SOS') },
    { value: 'NONE', label: t('common:actions.skip', { defaultValue: 'None' }) },
  ] as const;

  const localizedCaregiverCategories = [
    { value: 'GEOFENCE', label: t('safety:safeZones.title') },
    { value: 'SOS', label: t('safety:alerts.types.SOS') },
    { value: 'OFFLINE', label: t('common:account.offlineBanner') },
    { value: 'ROUTINE', label: t('notifications:settings.categories.routines') },
  ] as const;

  const localizedChannelCategories = [
    {
      key: 'safety_alerts_enabled' as const,
      label: t('notifications:settings.categories.safety'),
      detail: t('notifications:settings.categories.safetyDesc'),
    },
    {
      key: 'routine_reminders_enabled' as const,
      label: t('notifications:settings.categories.routines'),
      detail: t('notifications:settings.categories.routinesDesc'),
    },
    {
      key: 'care_circle_updates_enabled' as const,
      label: t('notifications:settings.categories.careCircle'),
      detail: t('notifications:settings.categories.careCircleDesc'),
    },
    {
      key: 'general_updates_enabled' as const,
      label: t('notifications:settings.categories.memories'),
      detail: t('notifications:settings.categories.memoriesDesc'),
    },
  ];

  const account = user?.id ?? null;
  const role = user?.role;

  const [base, setBase] = useState<NotificationSettings | null>(null);
  const [changes, setChanges] = useState<Patch>({});
  const [error, setError] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const [permission, setPermission] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const activeAccount = useRef(account);
  activeAccount.current = account;
  const saveLock = useRef(false);
  const focused = useRef(false);
  const discardConfirmed = useRef(false);

  const refreshOsPermission = useCallback(async () => {
    if (Platform.OS === 'web') return;
    try {
      const next = await checkNotificationPermissions();
      if (focused.current) setPermission(next);
    } catch {}
  }, [checkNotificationPermissions]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      discardConfirmed.current = false;
      let alive = true;
      setBase(null);
      setChanges({});
      setError(null);
      setPermission(null);
      setSaveMessage(null);

      if (account) {
        void fetchNotificationSettings()
          .then((s) => {
            if (!alive) return;
            if (s.user_id !== account || s.role !== role) throw Error('Invalid account');
            setBase(s);
          })
          .catch(() => {
            if (alive) setError(account);
          });

        if (Platform.OS !== 'web') {
          void checkNotificationPermissions()
            .then((v) => {
              if (alive) setPermission(v);
            })
            .catch(() => {});
        }
      }

      return () => {
        alive = false;
        focused.current = false;
      };
    }, [account, role, rev, checkNotificationPermissions]),
  );

  const loaded = base?.user_id === account && base?.role === role;
  const settings = loaded ? { ...base!, ...changes } : null;
  const dirty = Object.keys(changes).length > 0;

  useEffect(() => {
    const unsub = nav.addListener('beforeRemove', (e: any) => {
      if (!dirty || discardConfirmed.current) return;
      e.preventDefault();
      Alert.alert(t('common:dates.discardTitle'), t('common:dates.discardMsg'), [
        { text: t('common:dates.keepEditing'), style: 'cancel' },
        {
          text: t('common:dates.discard'),
          style: 'destructive',
          onPress: () => {
            discardConfirmed.current = true;
            nav.dispatch(e.data.action);
          },
        },
      ]);
    });
    return unsub;
  }, [nav, dirty, t]);

  const patch = <K extends keyof Patch>(key: K, value: Patch[K]) => {
    if (!loaded || saving) return;
    setSaveMessage(null);
    setChanges((prev) => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    if (!settings || !account || !dirty || saveLock.current || activeAccount.current !== account || !focused.current) {
      return;
    }
    saveLock.current = true;
    setSaving(true);
    setSaveMessage(null);
    try {
      const next = await updateNotificationSettings(changes);
      if (next.user_id !== account || next.role !== role) throw Error('Invalid settings response');
      if (activeAccount.current === account && focused.current) {
        setBase(next);
        setChanges({});
        setSaveMessage(t('common:actions.done'));
      }
    } catch {
      if (activeAccount.current === account && focused.current) {
        setSaveMessage(t('errors:GENERIC'));
      }
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const confirmSave = () => {
    const reducingUrgent =
      changes.critical_alert_pref === 'NONE' ||
      changes.safety_alerts_enabled === false ||
      (Array.isArray(changes.alert_categories) &&
        base?.alert_categories?.includes('SOS') &&
        !changes.alert_categories.includes('SOS'));

    if (reducingUrgent) {
      Alert.alert(
        t('notifications:settings.categories.safety'),
        t('notifications:settings.permissionBannerBody'),
        [
          { text: t('common:actions.cancel'), style: 'cancel' },
          { text: t('common:actions.saveChanges'), onPress: () => void save() },
        ],
      );
    } else {
      void save();
    }
  };

  const back = () => {
    if (dirty) {
      Alert.alert(t('common:dates.discardTitle'), t('common:dates.discardMsg'), [
        { text: t('common:dates.keepEditing'), style: 'cancel' },
        { text: t('common:dates.discard'), style: 'destructive', onPress: () => nav.goBack() },
      ]);
    } else {
      nav.goBack();
    }
  };

  const openDeviceSettings = () =>
    void Linking.openSettings().catch(() =>
      Alert.alert(t('common:actions.openSettings'), t('notifications:settings.permissionBannerBody')),
    );

  const handleEnablePermission = async () => {
    await requestNotificationPermissions();
    await refreshOsPermission();
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: p.bg }}>
      <UHeader title={t('notifications:settings.title')} back={back} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 28,
          gap: 16,
          width: '100%',
          maxWidth: 760,
          alignSelf: 'center',
        }}
      >
        <UCard>
          <UT size={18} kind="heading">
            {t('notifications:settings.title')}
          </UT>
          <UT color={permission === 'denied' ? p.danger : p.muted}>
            {Platform.OS === 'web'
              ? t('caregiver:dashboard.pushBrowser')
              : permission === 'granted'
                ? t('caregiver:dashboard.pushGranted')
                : permission === 'denied'
                  ? t('notifications:settings.permissionBannerBody')
                  : permission === 'undetermined'
                    ? t('notifications:settings.permissionBannerTitle')
                    : t('common:loading')}
          </UT>
          {Platform.OS !== 'web' ? (
            <View style={{ gap: 10 }}>
              {permission !== 'granted' ? (
                <UButton label={t('notifications:settings.enablePermission')} onPress={() => void handleEnablePermission()} />
              ) : null}
              <UButton label={t('common:actions.openSettings')} secondary onPress={openDeviceSettings} />
            </View>
          ) : null}
        </UCard>

        {!account ? (
          <UNotice title={t('errors:UNAUTHORIZED')} />
        ) : error === account ? (
          <UNotice
            title={t('errors:GENERIC')}
            message={t('common:actions.tryAgain')}
            retry={() => setRev((v) => v + 1)}
            error
          />
        ) : !settings ? (
          <ULoading />
        ) : (
          <>
            <UCard>
              <UT kind="heading" size={18}>
                {t('notifications:settings.title')}
              </UT>
              <UT color={p.muted}>
                {t('notifications:settings.permissionBannerBody')}
              </UT>
              {localizedChannelCategories.map((cat) => (
                <View
                  key={cat.key}
                  className="flex-row items-center"
                  style={{ minHeight: 58, gap: 12, paddingVertical: 4 }}
                >
                  <View className="flex-1" style={{ gap: 2 }}>
                    <UT kind="medium">{cat.label}</UT>
                    <UT size={13} color={p.muted}>
                      {cat.detail}
                    </UT>
                  </View>
                  <Switch
                    accessibilityLabel={cat.label}
                    disabled={saving}
                    value={(settings[cat.key] ?? true) === true}
                    onValueChange={(v) => patch(cat.key, v)}
                    trackColor={{ false: p.border, true: p.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))}
            </UCard>

            {role === 'FAMILY' ? (
              <>
                <UCard>
                  <UT kind="heading" size={18}>
                    {t('notifications:settings.categories.memories')}
                  </UT>
                  <UT color={p.muted}>{t('notifications:settings.categories.memoriesDesc')}</UT>
                  <UChoices
                    options={digestOptions}
                    value={settings.digest_frequency ?? ''}
                    disabled={saving}
                    onChange={(v) => patch('digest_frequency', v)}
                  />
                </UCard>
                <UCard>
                  <UT kind="heading" size={18}>
                    {t('notifications:settings.categories.safety')}
                  </UT>
                  <UT color={p.muted}>
                    {t('notifications:settings.categories.safetyDesc')}
                  </UT>
                  <UChoices
                    options={criticalOptions}
                    value={settings.critical_alert_pref ?? ''}
                    disabled={saving}
                    onChange={(v) => patch('critical_alert_pref', v)}
                  />
                  {settings.critical_alert_pref === 'NONE' ? (
                    <UT color={p.danger}>{t('notifications:settings.permissionBannerBody')}</UT>
                  ) : settings.critical_alert_pref === 'SOS_ONLY' ? (
                    <UT color={p.warning}>{t('notifications:settings.categories.safetyDesc')}</UT>
                  ) : null}
                </UCard>
              </>
            ) : null}

            {role === 'PATIENT' ? (
              <UCard>
                <UT kind="heading" size={18}>
                  {t('notifications:settings.categories.routines')}
                </UT>
                <UT color={p.muted}>
                  {t('notifications:settings.categories.routinesDesc')}
                </UT>
                {(
                  [
                    { key: 'reminder_sounds', label: t('notifications:settings.categories.routines') },
                    { key: 'reminder_vibration', label: t('notifications:settings.categories.safety') },
                  ] as const
                ).map((x) => (
                  <View key={x.key} className="flex-row items-center" style={{ minHeight: 52, gap: 12 }}>
                    <View className="flex-1">
                      <UT kind="medium">{x.label}</UT>
                    </View>
                    <Switch
                      accessibilityLabel={x.label}
                      disabled={saving}
                      value={settings[x.key] === true}
                      onValueChange={(v) => patch(x.key, v)}
                      trackColor={{ false: p.border, true: p.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                ))}
              </UCard>
            ) : null}

            {role === 'CAREGIVER' ? (
              <UCard>
                <UT kind="heading" size={18}>
                  {t('notifications:settings.categories.safety')}
                </UT>
                <UT color={p.muted}>{t('notifications:settings.categories.safetyDesc')}</UT>
                {localizedCaregiverCategories.map((x) => (
                  <View key={x.value} className="flex-row items-center" style={{ minHeight: 52, gap: 12 }}>
                    <View className="flex-1">
                      <UT kind="medium">{x.label}</UT>
                    </View>
                    <Switch
                      accessibilityLabel={x.label}
                      disabled={saving || !Array.isArray(settings.alert_categories)}
                      value={settings.alert_categories?.includes(x.value) === true}
                      onValueChange={(v) => {
                        const current = settings.alert_categories ?? [];
                        patch(
                          'alert_categories',
                          v ? [...new Set([...current, x.value])] : current.filter((c) => c !== x.value),
                        );
                      }}
                      trackColor={{ false: p.border, true: p.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                ))}
              </UCard>
            ) : null}

            <UNotice
              title={t('caregiver:dashboard.alertsSafetyNote')}
              message={t('notifications:settings.categories.safetyDesc')}
              icon="shield-checkmark-outline"
            />
            {saveMessage ? (
              <UT color={saveMessage === t('common:actions.done') ? p.success : p.danger}>{saveMessage}</UT>
            ) : null}
          </>
        )}
      </ScrollView>
      {settings ? (
        <View
          style={{
            paddingHorizontal: 20,
            paddingVertical: 12,
            backgroundColor: p.bg,
            borderTopWidth: 1,
            borderTopColor: p.border,
          }}
        >
          <UButton label={t('common:actions.saveChanges')} disabled={!dirty} busy={saving} onPress={confirmSave} />
        </View>
      ) : null}
    </SafeAreaView>
  );
};
