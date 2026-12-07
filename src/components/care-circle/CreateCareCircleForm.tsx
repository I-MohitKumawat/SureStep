import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CircleButton, CircleHeader, CircleText, useCirclePalette } from './CircleUI';
import { KeyboardAwareScreenContainer, useKeyboardScrollIntoView } from '../shared/KeyboardAwareContainer';
interface CreateCareCircleFormProps { name:string; submitting:boolean; onChangeName:(name:string)=>void; onCreate:()=>void; onBack:()=>void; }
export const CreateCareCircleForm: React.FC<CreateCareCircleFormProps> = ({name,submitting,onChangeName,onCreate,onBack}) => {
 const p=useCirclePalette(); const [focused,setFocused]=useState(false); const scrollProps=useKeyboardScrollIntoView();
 return <SafeAreaView edges={['left','right']} style={{flex:1,backgroundColor:p.bg}}>
 <KeyboardAwareScreenContainer applyBottomSafeArea>
 <CircleHeader title="Create Care Circle" onBack={onBack}/>
 <ScrollView ref={scrollProps.scrollRef} onScroll={scrollProps.onScroll} scrollEventThrottle={scrollProps.scrollEventThrottle} keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,paddingBottom:24,gap:16,width:'100%',maxWidth:560,alignSelf:'center'}}>
 <View style={{backgroundColor:p.soft,borderRadius:24,padding:24,alignItems:'center',gap:12}}>
 <View style={{width:76,height:76,borderRadius:24,backgroundColor:p.surface,alignItems:'center',justifyContent:'center'}}><Ionicons name="people-outline" size={38} color={p.accent}/></View>
 <CircleText kind="title">Better care, together.</CircleText><CircleText>Bring family and caregivers into one trusted circle.</CircleText>
 </View>
 <View style={{backgroundColor:p.surface,borderRadius:20,borderWidth:1,borderColor:p.border,padding:16,gap:12}}>
 <CircleText kind="label">Circle name *</CircleText>
 <TextInput value={name} onChangeText={onChangeName} editable={!submitting} accessibilityLabel="Care Circle name" placeholder="e.g. Ramesh's Care Circle" placeholderTextColor={p.muted} autoCapitalize="words" onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} style={{minHeight:54,borderRadius:12,borderWidth:1,borderColor:focused?p.accent:p.border,backgroundColor:p.bg,color:p.text,paddingHorizontal:14,fontSize:16}}/>
 <CircleText kind="caption">Choose a name everyone can recognize.</CircleText>
 <View style={{height:1,backgroundColor:p.border}}/>
 <View style={{flexDirection:'row',gap:12,alignItems:'center'}}><Ionicons name="shield-checkmark-outline" size={28} color={p.accent}/><View style={{flex:1,gap:4}}><CircleText kind="label">You'll be the circle owner</CircleText><CircleText>Manage members and care permissions.</CircleText></View></View>
 </View>
 <CircleText kind="caption">Invite trusted people after creating your circle.</CircleText>
 </ScrollView>
 <View style={{padding:16,borderTopWidth:1,borderColor:p.border,backgroundColor:p.surface}}><CircleButton label={submitting?'Creating circle…':'Create Care Circle'} icon="add-circle-outline" onPress={onCreate} busy={submitting} disabled={!name.trim()}/></View>
 </KeyboardAwareScreenContainer></SafeAreaView>;
};
