/**
 * SureStep — src/components/ui/LanguagePickerModal.tsx
 * Accessible app_locale picker in native scripts (English / ಕನ್ನಡ / हिन्दी).
 * Keeps English clearly labeled so any user can switch back easily.
 */
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeContext';
import { getAvailableAppLocales, type AppLocaleOption, type ReleasedAppLocale } from '../../i18n/config';
import { useAppTranslation } from '../../i18n';
import { getIndicSafeTextStyle } from '../../i18n/typography';

export interface LanguagePickerModalProps {
  visible: boolean;
  currentLocale: ReleasedAppLocale | string;
  onSelect: (locale: ReleasedAppLocale) => void | Promise<void>;
  onClose: () => void;
  title?: string;
}

export const LanguagePickerModal: React.FC<LanguagePickerModalProps> = ({
  visible,
  currentLocale,
  onSelect,
  onClose,
  title,
}) => {
  const { colors } = useTheme();
  const { t } = useAppTranslation('common');
  const options = getAvailableAppLocales();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderSubtle,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.header}>
            <Text
              style={[
                styles.title,
                { color: colors.textPrimary },
                getIndicSafeTextStyle(19, { latinRatio: 1.3 }),
              ]}
            >
              {title || t('language.chooseLanguage')}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('actions.close')}
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text
            style={[
              styles.subtitle,
              { color: colors.textSecondary },
              getIndicSafeTextStyle(14, { latinRatio: 1.38 }),
            ]}
          >
            {t('language.selectPrompt')}
          </Text>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {options.map((opt: AppLocaleOption) => {
              const selected = opt.code === currentLocale;
              const isIndic = opt.code === 'kn' || opt.code === 'hi';
              return (
                <TouchableOpacity
                  key={opt.code}
                  activeOpacity={0.78}
                  onPress={() => {
                    void onSelect(opt.code as ReleasedAppLocale);
                    onClose();
                  }}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: selected ? `${colors.accent}18` : colors.background,
                      borderColor: selected ? colors.accent : colors.borderSubtle,
                    },
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${opt.nativeLabel} (${opt.englishLabel})`}
                >
                  <View style={styles.optionTextWrap}>
                    <Text
                      style={[
                        styles.nativeName,
                        {
                          color: colors.textPrimary,
                          lineHeight: isIndic ? 28 : 24,
                        },
                      ]}
                    >
                      {opt.nativeLabel}
                    </Text>
                    <Text
                      style={[
                        styles.englishName,
                        { color: colors.textSecondary },
                        getIndicSafeTextStyle(13, { latinRatio: 1.35 }),
                      ]}
                    >
                      {opt.englishLabel}
                      {opt.reviewStatus === 'NEEDS_NATIVE_REVIEW' ? ` · ${t('language.reviewBadge')}` : ''}
                    </Text>
                  </View>
                  <MaterialCommunityIcons
                    name={selected ? 'check-circle' : 'circle-outline'}
                    size={22}
                    color={selected ? colors.accent : colors.textSecondary}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text
            style={[
              styles.footerNote,
              { color: colors.textSecondary },
              getIndicSafeTextStyle(13, { latinRatio: 1.4 }),
            ]}
          >
            {t('language.switchInstantNote')} {t('language.englishAlwaysAvailable')}
          </Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    maxHeight: '82%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 6,
  },
  title: {
    flex: 1,
    fontSize: 19,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    marginBottom: 14,
  },
  list: {
    maxHeight: 320,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 10,
    minHeight: 58,
  },
  optionTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  nativeName: {
    fontSize: 17,
    fontWeight: '700',
  },
  englishName: {
    fontSize: 13,
    marginTop: 2,
  },
  footerNote: {
    fontSize: 12.5,
    marginTop: 8,
  },
});

export default LanguagePickerModal;
