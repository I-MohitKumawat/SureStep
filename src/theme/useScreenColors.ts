import {useAuth} from '../context/AuthContext';
import {useRolePalette,type DesignRole} from './rolePalette';
import {C as base} from './colors';
export function useScreenColors(forRole?:DesignRole){
 const {user}=useAuth();const role=forRole??(user?.role==='CAREGIVER'?'CAREGIVER':user?.role==='FAMILY'?'FAMILY':'PATIENT');
 const p=useRolePalette(role);
 return {...base,primary:p.primary,accent:p.accent,primaryLight:p.soft,primaryDark:p.primary,bg:p.bg,headerBg:p.soft,surface:p.surface,surfaceAlt:p.dark?p.bg:p.soft,border:p.border,borderMid:p.border,textPrimary:p.ink,textBody:p.ink,textSecondary:p.muted,textLabel:p.accent,textMuted:p.muted,error:p.danger,safe:p.dark?'#203B34':'#D1FAE5',safeText:p.dark?'#A7F3D0':'#065F46',safeBorder:p.dark?'#477D66':'#6EE7B7',pending:p.surface,pendingBorder:p.border,done:p.accent,unsureBg:p.dark?'#382D1C':'#F6F1DB',skipBg:p.dark?p.border:'#E8EDF3',dark:p.dark,dangerBg:p.dangerBg};
}
export type ScreenColors=ReturnType<typeof useScreenColors>;
