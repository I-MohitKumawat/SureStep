/**
 * SureStep — src/theme/ThemeContext.tsx
 * Light/dark theme provider. Single instance — wraps entire app in AppShell.
 * Migrated from: packages/ui/theme/ThemeProvider.tsx (converted to proper TSX)
 * Exports: ThemeProvider, useTheme, useThemePreference
 */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme as useNativeWindColorScheme } from 'nativewind';
import { type ColorMode, type Theme, createTheme } from './tokens';

type ThemeContextValue = {
  theme:             Theme;
  modePreference:    'system' | ColorMode;
  setModePreference: (value: 'system' | ColorMode) => void;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

type ThemeProviderProps = {
  children:     ReactNode;
  initialMode?: 'system' | ColorMode;
};

export const ThemeProvider = ({ children, initialMode }: ThemeProviderProps) => {
  const systemScheme = useColorScheme();
  const {setColorScheme}=useNativeWindColorScheme();
  const [modePreference, setPreference] = useState<'system' | ColorMode>(
    initialMode ?? 'system',
  );
  const touched=useRef(false);
  useEffect(()=>{let active=true;if(initialMode===undefined){void AsyncStorage.getItem('@surestep:appearance').then(v=>{if(active&&!touched.current&&(v==='system'||v==='light'||v==='dark'))setPreference(v);}).catch(()=>{});}return()=>{active=false;};},[initialMode]);
  const setModePreference=useCallback((value:'system'|ColorMode)=>{touched.current=true;setPreference(value);void AsyncStorage.setItem('@surestep:appearance',value).catch(()=>{});},[]);
  const resolvedMode: ColorMode =
    modePreference === 'system'
      ? systemScheme === 'dark' ? 'dark' : 'light'
      : modePreference;

  useEffect(()=>{setColorScheme(modePreference);},[modePreference,setColorScheme]);
  const value = useMemo<ThemeContextValue>(
    () => ({ theme: createTheme(resolvedMode), modePreference, setModePreference }),
    [resolvedMode, modePreference, setModePreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

/** Returns the active Theme object. Must be used inside ThemeProvider. */
export const useTheme = (): Theme => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx.theme;
};

/** Returns modePreference and the setter. */
export const useThemePreference = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useThemePreference must be used within a ThemeProvider');
  return { modePreference: ctx.modePreference, setModePreference: ctx.setModePreference };
};
