import {useTheme} from './ThemeContext';
export type DesignRole='PATIENT'|'FAMILY'|'CAREGIVER';
export function useRolePalette(role:DesignRole){
 const {mode,colors}=useTheme();const dark=mode==='dark';
 const accents=role==='FAMILY'?{primary:'#655481',accent:dark?'#D4C2F8':'#655481',soft:dark?'#30283F':'#ECE3F8',bg:dark?'#18151E':'#F7F4FA',surface:dark?'#24202D':'#FFFFFF',border:dark?'#42394F':'#E5DDED'}:role==='CAREGIVER'?{primary:'#256C78',accent:dark?'#9BE2E4':'#256C78',soft:dark?'#203D43':'#D2F1F1',bg:dark?'#121D20':'#F1F8F8',surface:dark?'#1C2B30':'#FFFFFF',border:dark?'#35494F':'#D5E6E7'}:{primary:'#0E7A67',accent:dark?'#6EE7B7':'#0E7A67',soft:dark?'#203E32':'#E4F3EC',bg:colors.background,surface:colors.surface,border:colors.borderSubtle};
 return {...accents,dark,ink:colors.textPrimary,muted:colors.textSecondary,danger:dark?'#FCA5A5':'#B91C1C',dangerBg:dark?'#42282F':'#FEF2F2'};
}
export type RolePalette=ReturnType<typeof useRolePalette>;
