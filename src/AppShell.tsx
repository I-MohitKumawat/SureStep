/**
 * SureStep — src/AppShell.tsx
 * Root wrapper for the entire app. Mounted once in App.tsx.
 * Provider order (outermost → innermost):
 *   GestureHandlerRootView → ThemeProvider → AuthProvider → NotificationProvider
 *   → SafeAreaProvider → NavigationContainer → RoleNavigator
 *
 * Context mounting rules:
 *   - AuthProvider: global (needed before NavigationContainer renders)
 *   - NotificationProvider: global (FCM token registered before any screen renders)
 *   - PatientStateProvider, TaskProvider, etc.: mounted INSIDE role navigators, NOT here.
 *     This enforces data isolation — a family member never touches task state.
 *
 * Font loading:
 *   - useInterFonts() blocks rendering until Inter is loaded.
 *   - AppLoading shows the splash screen while fonts are loading.
 *
 * Auth: Firebase Auth (via AuthContext → onAuthStateChanged).
 *   No provider wrapper needed at this level — Firebase is initialized by the
 *   singleton in src/config/firebase.ts, which AuthContext imports directly.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Appearance, StatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';

import { initAppI18n }          from './i18n';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { AuthProvider }         from './context/AuthContext';
import { CaregiverProvider }    from './context/CaregiverContext';
import { NotificationProvider, useNotifications } from './context/NotificationContext';
import { NotificationBanner }   from './components/shared/NotificationBanner';
import { AlertProvider }        from './context/AlertContext';
import { PatientTrackingProvider } from './context/PatientTrackingContext';
import { RoleNavigator }        from './navigation/RoleNavigator';
import { useInterFonts }        from './theme/fonts';
import { C } from './theme/colors';

/** Inner shell — reads NotificationContext for the banner. */
const AppShellInner: React.FC = () => {
  const { banner, dismissBanner, navigationRef } = useNotifications();
  const { mode, colors } = useTheme();
  const navTheme = useMemo(() => {
    const base = mode === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.borderSubtle,
        notification: colors.error,
      },
    };
  }, [mode, colors]);

  return (
    <View style={[s.root, { backgroundColor: colors.background }]}>
      <StatusBar
        barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={colors.background}
      />
      <NavigationContainer ref={navigationRef} theme={navTheme}>
        <RoleNavigator />
      </NavigationContainer>
      <NotificationBanner
        visible={banner.visible}
        title={banner.title}
        body={banner.body}
        type={banner.type}
        contentAccessAllowed={banner.contentAccessAllowed}
        onPress={banner.onPress}
        onDismiss={dismissBanner}
      />
    </View>
  );
};

const AppShell: React.FC = () => {
  const fontsLoaded = useInterFonts();
  const [i18nReady, setI18nReady] = useState(false);

  useEffect(() => {
    let active = true;
    void initAppI18n()
      .catch(() => undefined)
      .finally(() => {
        if (active) setI18nReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Block render until fonts and i18n locale bundle are ready (prevents FOUT and wrong-language flash)
  if (!fontsLoaded || !i18nReady) {
    const systemDark = Appearance.getColorScheme() === 'dark';
    return (
      <View style={[s.splash, { backgroundColor: systemDark ? '#121816' : C.bg }]}>
        <ActivityIndicator size="large" color={C.primary} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={s.root}>
      <ThemeProvider>
        <AuthProvider>
          <PatientTrackingProvider>
            <AlertProvider>
              <CaregiverProvider>
                <NotificationProvider>
                  <SafeAreaProvider>
                    <AppShellInner />
                  </SafeAreaProvider>
                </NotificationProvider>
              </CaregiverProvider>
            </AlertProvider>
          </PatientTrackingProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
};

const s = StyleSheet.create({
  root:   { flex: 1 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
});

export default AppShell;
