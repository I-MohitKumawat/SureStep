/**
 * SureStep — src/utils/routineConfirmation.ts
 *
 * Shared early-completion confirmation helper based on occurrence scheduled time & timezone.
 * Enforces that MEDICATION early completions NEVER support permanent suppression.
 */
import { Alert } from 'react-native';
import i18n from '../i18n';
import { formatTimeDisplay, isEarlyOccurrenceCompletion } from './routineUtils';

export interface EarlyConfirmationContext {
  occurrence: {
    id: string;
    title: string;
    category?: string | null;
    scheduled_date?: string | null;
    scheduled_time?: string | null;
    schedule_timezone?: string | null;
    status?: string | null;
  };
  suppressNonMedicationEarlyConfirmation: boolean;
  onConfirmComplete: () => Promise<void>;
  onSuppressFutureNonMedication?: () => Promise<void>;
  now?: Date;
}

/**
 * Evaluates early-completion confirmation policy cleanly.
 * Returns a boolean promise resolved after user choice (true if completion proceeded, false if cancelled).
 */
export async function confirmEarlyRoutineCompletionIfNeeded(
  ctx: EarlyConfirmationContext,
): Promise<boolean> {
  const { occurrence, suppressNonMedicationEarlyConfirmation, onConfirmComplete, onSuppressFutureNonMedication, now } = ctx;
  const early = isEarlyOccurrenceCompletion(occurrence, now);

  if (!early) {
    await onConfirmComplete();
    return true;
  }

  const isMedication = String(occurrence.category || '').toUpperCase() === 'MEDICATION';
  if (!isMedication && suppressNonMedicationEarlyConfirmation) {
    await onConfirmComplete();
    return true;
  }

  const timeLabel = formatTimeDisplay(occurrence.scheduled_time);
  const title = isMedication
    ? String(i18n.t('routines:patientCard.earlyMedTitle'))
    : String(i18n.t('routines:patientCard.earlyRoutineTitle'));
  const message = isMedication
    ? String(i18n.t('routines:patientCard.earlyMedBody', { title: occurrence.title, time: timeLabel }))
    : String(i18n.t('routines:patientCard.earlyRoutineBody', { title: occurrence.title, time: timeLabel }));

  return new Promise<boolean>((resolve) => {
    const buttons: Array<{
      text: string;
      style?: 'cancel' | 'destructive' | 'default';
      onPress?: () => void;
    }> = [
      {
        text: String(i18n.t('common:actions.cancel')),
        style: 'cancel',
        onPress: () => resolve(false),
      },
      {
        text: String(i18n.t('routines:patientCard.earlyConfirmYes')),
        onPress: () => {
          void onConfirmComplete().then(
            () => resolve(true),
            () => resolve(false),
          );
        },
      },
    ];

    if (!isMedication && onSuppressFutureNonMedication) {
      buttons.push({
        text: String(i18n.t('routines:patientCard.earlyConfirmMute')),
        onPress: () => {
          void onSuppressFutureNonMedication().catch(() => {});
          void onConfirmComplete().then(
            () => resolve(true),
            () => resolve(false),
          );
        },
      });
    }

    Alert.alert(title, message, buttons, { cancelable: true, onDismiss: () => resolve(false) });
  });
}
