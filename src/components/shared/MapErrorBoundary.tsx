import React,{Component,type ErrorInfo,type ReactNode} from 'react';
import {View,Text,Pressable} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useTheme} from '../../theme/ThemeContext';
import {F} from '../../theme/fonts';
interface Props {children:ReactNode;fallback?:ReactNode;}
interface State {hasError:boolean;}
function MapRetry({retry}:{retry:()=>void}){const dark=useTheme().mode==='dark';const ink=dark?'#F5F1FA':'#292337',muted=dark?'#C2B6CF':'#655B73';return <View style={{flex:1,alignItems:'center',justifyContent:'center',padding:16,gap:10,backgroundColor:dark?'#24202D':'#FFFFFF'}}><Ionicons name="map-outline" size={32} color={muted}/><Text style={{fontFamily:F.semiBold,fontSize:17,color:ink}}>Map unavailable</Text><Text style={{fontFamily:F.regular,fontSize:13,color:muted,textAlign:'center'}}>Check your connection and try again.</Text><Pressable accessibilityRole="button" onPress={retry} style={{minHeight:44,justifyContent:'center',paddingHorizontal:20,borderRadius:12,backgroundColor:'#655481'}}><Text style={{fontFamily:F.semiBold,fontSize:14,color:'#FFFFFF'}}>Try again</Text></Pressable></View>;}
export class MapErrorBoundary extends Component<Props,State>{state:State={hasError:false};static getDerivedStateFromError():State{return {hasError:true};}componentDidCatch(_error:Error,_info:ErrorInfo){console.warn('[MapErrorBoundary] map render failed');}render(){return this.state.hasError?(this.props.fallback??<MapRetry retry={()=>this.setState({hasError:false})}/>):this.props.children;}}
