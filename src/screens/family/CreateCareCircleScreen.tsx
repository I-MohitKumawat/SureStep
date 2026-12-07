import React, { useRef, useState } from 'react';
import { Modal, View, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FamilyStackParams } from '../../types/navigation.types';
import { useFamilyContext } from '../../context/FamilyContext';
import { createCareCircle } from '../../services/careCircleService';
import { CreateCareCircleForm } from '../../components/care-circle/CreateCareCircleForm';
import { FamilyButton, FT, useFamilyPalette } from '../../components/family/FamilyUI';

type Props = NativeStackScreenProps<FamilyStackParams, 'CreateCareCircleScreen'>;
type Result = { title: string; message: string; success: boolean; closeScreen: boolean };
export const CreateCareCircleScreen: React.FC<Props> = ({ navigation }) => {
  const { reloadFamilyData, setActiveCircleId } = useFamilyContext();
  const p = useFamilyPalette();
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const inFlight = useRef(false);
  const dismiss = () => { const goBack = result?.closeScreen; setResult(null); if (goBack) navigation.goBack(); };
  const handleCreate = async () => {
    const trimmed = name.trim();
    if (!trimmed || inFlight.current || result) return;
    inFlight.current = true; setSubmitting(true);
    try {
      const circle = await createCareCircle(trimmed);
      if (circle?.id) setActiveCircleId(circle.id);
      let message = `“${trimmed}” has been created. You can now invite people to your circle.`;
      try { await reloadFamilyData(); } catch { message = 'Your circle was created. Refresh People to load it.'; }
      setResult({ title: 'Care Circle created', message, success: true, closeScreen: true });
    } catch (err: any) {
      const body = err?.response?.data;
      const code = body?.error?.code ?? body?.code ?? err?.code;
      if (code === 'ACTIVE_CIRCLE_EXISTS') {
        try { await reloadFamilyData(); } catch { /* User can retry from People. */ }
        setResult({ title: 'You already have a circle', message: 'Return to People to view your existing Care Circle.', success: false, closeScreen: true });
      } else {
        setResult({ title: 'Could not create your circle', message: 'Please check your connection and try again.', success: false, closeScreen: false });
      }
    } finally { inFlight.current = false; setSubmitting(false); }
  };
  return <>
    <CreateCareCircleForm name={name} submitting={submitting} onChangeName={setName} onCreate={handleCreate} onBack={() => { if (!inFlight.current) navigation.goBack(); }} />
    <Modal transparent visible={!!result} animationType="fade" onRequestClose={dismiss}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.58)', justifyContent: 'center', padding: 24 }}>
        <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 420, maxHeight: '85%', alignSelf: 'center', backgroundColor: p.surface, borderRadius: 24, borderWidth: 1, borderColor: p.border, padding: 22, gap: 16 }}>
          <ScrollView contentContainerStyle={{ alignItems: 'center', gap: 12 }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: result?.success ? p.successBg : p.soft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={result?.success ? 'checkmark-circle-outline' : 'information-circle-outline'} size={34} color={result?.success ? p.success : p.accent} /></View>
            <FT size={23} kind="heading" style={{ textAlign: 'center' }}>{result?.title}</FT>
            <FT color={p.muted} style={{ textAlign: 'center' }}>{result?.message}</FT>
          </ScrollView>
          <FamilyButton label={result?.closeScreen ? 'Continue' : 'Try again'} onPress={dismiss} />
        </View>
      </View>
    </Modal>
  </>;
};
