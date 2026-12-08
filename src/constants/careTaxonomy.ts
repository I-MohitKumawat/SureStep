/**
 * SureStep — src/constants/careTaxonomy.ts
 * Canonical identifiers and label formatters for caregiver roles, specializations,
 * capabilities, and shift schedules across onboarding, profile edit, and discovery.
 */
import {
  CANONICAL_CAPABILITIES,
  CANONICAL_SHIFTS,
  CAPABILITY_OPTIONS,
  SHIFT_OPTIONS,
  type CanonicalCapability,
} from '../types/care.types';
import { i18n } from '../i18n';

export interface TaxonomyOption {
  id: string;
  label: string;
}

export const PROFESSIONAL_ROLE_OPTIONS: TaxonomyOption[] = [
  { id: 'DEMENTIA_SPECIALIST', label: 'Dementia Care Specialist' },
  { id: 'GERIATRIC_CAREGIVER', label: 'Geriatric Caregiver' },
  { id: 'NURSE_CLINICAL', label: 'Nursing & Clinical Assistant' },
  { id: 'GENERAL_CAREGIVER', label: 'General Home Care Aide' },
  { id: 'PALLIATIVE_CARE', label: 'Palliative & End-of-Life Care' },
  { id: 'COMPANION', label: 'Companion Caregiver' },
  { id: 'OTHER', label: 'Other Care Professional' },
];

export const SPECIALIZATION_OPTIONS: TaxonomyOption[] = [
  { id: 'alzheimers', label: "Alzheimer's Disease" },
  { id: 'vascular_dementia', label: 'Vascular Dementia' },
  { id: 'lewy_body', label: 'Lewy Body Dementia' },
  { id: 'ftd', label: 'Frontotemporal Dementia (FTD)' },
  { id: 'mci', label: 'Mild Cognitive Impairment (MCI)' },
  { id: 'parkinsons', label: "Parkinson's Disease" },
  { id: 'post_stroke', label: 'Post-Stroke Recovery' },
];

export const TRANSPORTATION_MODE_OPTIONS: TaxonomyOption[] = [
  { id: 'OWN_VEHICLE', label: 'Own Vehicle' },
  { id: 'PUBLIC_TRANSPORT', label: 'Public Transport' },
  { id: 'NONE', label: 'No Personal Transport' },
];

export const AVAILABILITY_STATUS_OPTIONS: TaxonomyOption[] = [
  { id: 'AVAILABLE', label: 'Available' },
  { id: 'LIMITED', label: 'Limited Availability' },
  { id: 'PAUSED', label: 'Paused (Hidden from Directory)' },
];

export const SUPPORT_NEED_OPTIONS: TaxonomyOption[] = [
  { id: 'memory_prompts', label: 'Gentle Memory Prompts' },
  { id: 'mobility_aid', label: 'Walking & Transfer Support' },
  { id: 'sundowning_support', label: 'Evening / Sundowning Calm Care' },
  { id: 'wandering_risk', label: 'Supervision & Wandering Prevention' },
  { id: 'daily_routines', label: 'Morning & Daily Routine Support' },
  { id: 'companionship', label: 'Conversation & Companionship' },
  { id: 'meal_assistance', label: 'Meal Preparation & Hydration' },
  { id: 'overnight_monitoring', label: 'Overnight Attentiveness' },
  { id: 'post_hospital_recovery', label: 'Post-Discharge Recovery Support' },
];

export const MARKETPLACE_REPORT_REASON_OPTIONS: TaxonomyOption[] = [
  { id: 'CONTAINS_CONTACT_INFO', label: 'Contains Phone, Email or Off-Platform Link' },
  { id: 'CONTAINS_PII_PHI', label: 'Exposes Address or Personal Medical Details' },
  { id: 'SPAM_SCAM', label: 'Spam or Suspicious Listing' },
  { id: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate or Unsafe Content' },
  { id: 'MISLEADING_CLAIMS', label: 'Misleading Credentials or Pricing' },
  { id: 'OTHER', label: 'Other Concern' },
];

export const TRANSPORTATION_LABELS: Record<string, string> = Object.fromEntries(
  TRANSPORTATION_MODE_OPTIONS.map((o) => [o.id, o.label]),
);

export const AVAILABILITY_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  AVAILABILITY_STATUS_OPTIONS.map((o) => [o.id, o.label]),
);

export const SUPPORT_NEED_LABELS: Record<string, string> = Object.fromEntries(
  SUPPORT_NEED_OPTIONS.map((o) => [o.id, o.label]),
);

export const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  PROFESSIONAL_ROLE_OPTIONS.map((o) => [o.id, o.label]),
);

export const SPECIALIZATION_LABELS: Record<string, string> = Object.fromEntries(
  SPECIALIZATION_OPTIONS.map((o) => [o.id, o.label]),
);

export const CAPABILITY_LABELS: Record<string, string> = Object.fromEntries(
  CAPABILITY_OPTIONS.map((o) => [o.id, o.label]),
);

export const SHIFT_LABELS: Record<string, string> = Object.fromEntries(
  SHIFT_OPTIONS.map((o) => [o.id, o.label]),
);

const LEGACY_SHIFT_ALIASES: Record<string, string> = {
  'day shift': 'DAY_SHIFT',
  'day shifts': 'DAY_SHIFT',
  'night shift': 'OVERNIGHT',
  overnight: 'OVERNIGHT',
  'full time': 'FULL_TIME',
  'emergency calls': 'ON_CALL',
};

const LEGACY_SPEC_ALIASES: Record<string, string> = {
  "alzheimer's": 'alzheimers',
  "alzheimer's disease": 'alzheimers',
  "alzheimer's care": 'alzheimers',
  'vascular dementia': 'vascular_dementia',
  'lewy body dementia': 'lewy_body',
  'frontotemporal dementia': 'ftd',
  'frontotemporal dementia (ftd)': 'ftd',
  'mild cognitive impairment': 'mci',
  'mild cognitive impairment (mci)': 'mci',
  "parkinson's disease": 'parkinsons',
  'post-stroke care': 'post_stroke',
  'post-stroke recovery': 'post_stroke',
};

function humanizeFallback(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function isCanonicalCapability(value: unknown): value is CanonicalCapability {
  return typeof value === 'string' && (CANONICAL_CAPABILITIES as readonly string[]).includes(value);
}

export function normalizeShiftIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const validSet = new Set<string>(CANONICAL_SHIFTS as readonly string[]);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const mapped = validSet.has(trimmed)
      ? trimmed
      : (LEGACY_SHIFT_ALIASES[trimmed.toLowerCase()] ?? trimmed);
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

export function normalizeSpecializationIds(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const mapped = SPECIALIZATION_LABELS[trimmed]
      ? trimmed
      : (LEGACY_SPEC_ALIASES[trimmed.toLowerCase()] ?? trimmed);
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

function tx(path: string, fallback: string): string {
  const translated = i18n.t(path as any, { defaultValue: fallback }) as unknown as string;
  return translated || fallback;
}

export function getTranslatedTaxonomyOptions(
  group:
    | 'roles'
    | 'specializations'
    | 'capabilities'
    | 'shifts'
    | 'supportNeeds'
    | 'reportReasons'
    | 'availabilityStatuses'
    | 'transportationModes',
  options: ReadonlyArray<{ id: string; label: string }>,
): TaxonomyOption[] {
  return options.map((o) => ({
    id: o.id,
    label: tx(`marketplace:taxonomy.${group}.${o.id}`, o.label),
  }));
}

export function formatRoleLabel(role?: string | null): string {
  if (!role) return tx('common:roles.CAREGIVER', 'Caregiver');
  const fallback = ROLE_LABELS[role] ?? humanizeFallback(role);
  return tx(`marketplace:taxonomy.roles.${role}`, fallback);
}

export function formatCapabilityLabel(cap: string): string {
  const fallback = CAPABILITY_LABELS[cap] ?? humanizeFallback(cap);
  return tx(`marketplace:taxonomy.capabilities.${cap}`, fallback);
}

export function formatSpecializationLabel(spec: string): string {
  const canonical = LEGACY_SPEC_ALIASES[spec.toLowerCase()] ?? spec;
  const fallback = SPECIALIZATION_LABELS[canonical] ?? humanizeFallback(spec);
  return tx(`marketplace:taxonomy.specializations.${canonical}`, fallback);
}

export function formatShiftLabel(shift: string): string {
  const canonical = LEGACY_SHIFT_ALIASES[shift.toLowerCase()] ?? shift;
  const fallback = SHIFT_LABELS[canonical] ?? humanizeFallback(shift);
  return tx(`marketplace:taxonomy.shifts.${canonical}`, fallback);
}

export function formatSupportNeedLabel(need: string): string {
  const fallback = SUPPORT_NEED_LABELS[need] ?? humanizeFallback(need);
  return tx(`marketplace:taxonomy.supportNeeds.${need}`, fallback);
}

export function formatCareTag(tag: string): string {
  if (SPECIALIZATION_LABELS[tag]) return formatSpecializationLabel(tag);
  if (CAPABILITY_LABELS[tag]) return formatCapabilityLabel(tag);
  if (SHIFT_LABELS[tag]) return formatShiftLabel(tag);
  const specAlias = LEGACY_SPEC_ALIASES[tag.toLowerCase()];
  if (specAlias) return formatSpecializationLabel(specAlias);
  return tag.includes('_') ? humanizeFallback(tag) : tag;
}
