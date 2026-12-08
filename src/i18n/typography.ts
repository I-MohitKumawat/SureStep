/**
 * SureStep — src/i18n/typography.ts
 * Indic-safe typography helpers (Kannada & Devanagari tall ascenders/matras/subscripts).
 */
import type { TextStyle } from 'react-native';
import i18n from './index';
import { isIndicLocale } from './config';

export function isActiveLocaleIndic(localeOverride?: string | null): boolean {
  return isIndicLocale(localeOverride ?? i18n.language);
}

/**
 * Returns an Indic-safe lineHeight (>= 1.6x for Kannada/Hindi, else standard ratio).
 */
export function getLocaleLineHeight(fontSize: number, latinRatio = 1.38, localeOverride?: string | null): number {
  const ratio = isActiveLocaleIndic(localeOverride) ? Math.max(latinRatio, 1.62) : latinRatio;
  return Math.ceil(fontSize * ratio);
}

/**
 * Removes positive letterSpacing for Indic scripts where tracking breaks conjunct shaping.
 */
export function getLocaleLetterSpacing(letterSpacing: number | undefined, localeOverride?: string | null): number | undefined {
  if (letterSpacing === undefined) return undefined;
  return isActiveLocaleIndic(localeOverride) ? 0 : letterSpacing;
}

/**
 * Normalizes TextStyle height/spacing safely for Kannada and Devanagari glyphs.
 */
export function getIndicSafeTextStyle(
  fontSize: number,
  options?: { latinRatio?: number; letterSpacing?: number; locale?: string | null },
): Pick<TextStyle, 'lineHeight' | 'letterSpacing'> {
  return {
    lineHeight: getLocaleLineHeight(fontSize, options?.latinRatio ?? 1.38, options?.locale),
    ...(options?.letterSpacing !== undefined
      ? { letterSpacing: getLocaleLetterSpacing(options.letterSpacing, options?.locale) }
      : {}),
  };
}
