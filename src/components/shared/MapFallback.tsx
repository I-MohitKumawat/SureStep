import React from 'react';
import {Pressable,Text,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useTheme} from '../../theme/ThemeContext';
import {F} from '../../theme/fonts';
import {openExternalMap} from '../../utils/externalMapNavigation';
import {useAppTranslation} from '../../i18n';
import {getIndicSafeTextStyle} from '../../i18n/typography';
interface MapFallbackProps {latitude?:number;longitude?:number;patientName?:string;errorMsg?:string;}
export const MapFallback:React.FC<MapFallbackProps>=({latitude,longitude,patientName: _patientName})=>{const {t}=useAppTranslation(['safety']);const dark=useTheme().mode==='dark';const bg=dark?'#24202D':'#FFFFFF',ink=dark?'#F5F1FA':'#292337',muted=dark?'#C2B6CF':'#655B73',accent=dark?'#D4C2F8':'#655481';const valid=typeof latitude==='number'&&Number.isFinite(latitude)&&Math.abs(latitude)<=90&&typeof longitude==='number'&&Number.isFinite(longitude)&&Math.abs(longitude)<=180;return <View style={{flex:1,minHeight:220,backgroundColor:bg,padding:18,alignItems:'center',justifyContent:'center',gap:12}}><Ionicons name="map-outline" size={36} color={accent}/><Text style={[{fontFamily:F.semiBold,fontSize:18,color:ink},getIndicSafeTextStyle(18,{latinRatio:1.4})]}>{t('safety:mapFallback.title')}</Text><Text style={[{fontFamily:F.regular,fontSize:14,color:muted,textAlign:'center'},getIndicSafeTextStyle(14,{latinRatio:1.45})]}>{valid?t('safety:mapFallback.withCoords'):t('safety:mapFallback.withoutCoords')}</Text>{valid?<Pressable accessibilityRole="button" onPress={()=>openExternalMap({latitude:latitude!,longitude:longitude!},'view')} style={{minHeight:48,justifyContent:'center',alignItems:'center',backgroundColor:'#655481',borderRadius:12,paddingHorizontal:16}}><Text style={[{fontFamily:F.semiBold,fontSize:14,color:'#FFFFFF'},getIndicSafeTextStyle(14,{latinRatio:1.4})]}>{t('safety:mapFallback.openCoords')}</Text></Pressable>:null}</View>;};
