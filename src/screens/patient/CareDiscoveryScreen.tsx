import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  TextInput,
  View,
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';

import { ScreenContainer } from '../../components/shared/ScreenContainer';
import { CaregiverCard } from '../../components/discovery/CaregiverCard';
import {
  DEFAULT_FILTERS,
  DiscoveryFilterModal,
  type FilterState,
} from '../../components/discovery/DiscoveryFilterModal';
import { useAuth } from '../../hooks/useAuth';
import { useFamilyContext } from '../../context/FamilyContext';
import { usePatientCareMode } from '../../hooks/usePatientCareMode';
import {
  fetchCaregiversDiscovery,
  type CaregiverListing,
} from '../../services/relationshipService';
import {useRolePalette} from '../../theme/rolePalette';
import {RButton,RCard,RIcon,RText} from '../../components/ui/RoleUI';
import type { PatientStackParams, FamilyStackParams } from '../../types/navigation.types';
import { useAppTranslation } from '../../i18n';
import { translateApiError } from '../../i18n/errorMap';

type NavigationProp = NativeStackNavigationProp<PatientStackParams & FamilyStackParams, 'CareDiscoveryScreen'>;
type ScreenRouteProp = RouteProp<PatientStackParams & FamilyStackParams, 'CareDiscoveryScreen'>;

interface QuickPill {
  key: string;
  label: string;
}

const QUICK_PILLS: QuickPill[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'Newest' },
  { key: 'dementia', label: 'Dementia Care' },
  { key: 'nurse', label: 'Clinical / Nurse' },
  { key: 'elder', label: 'Elder Care' },
  { key: 'day', label: 'Day Shifts' },
  { key: 'overnight', label: 'Overnight' },
];

export const CareDiscoveryScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<ScreenRouteProp>();
  const { t } = useAppTranslation(['marketplace', 'common', 'errors']);
  const { user } = useAuth();
  const p=useRolePalette(user?.role==='FAMILY'?'FAMILY':'PATIENT');

  const { patients, patient: familyPatient, isLoading: isFamilyLoading, isOwner, hasPermission } = useFamilyContext();
  const careMode = usePatientCareMode();

  const isFamilyUser = user?.role === 'FAMILY';
  const canDiscoverCaregivers = isFamilyUser
    ? isOwner || hasPermission('Search/Request Caregivers')
    : user?.role === 'PATIENT'
      ? careMode.canFindCaregivers
      : false;
  const routePatientId = route.params?.targetPatientId;
  const authorizedFamilyPatient = routePatientId ? patients.find((p) => p.id === routePatientId) : familyPatient;
  const effectivePatientId = isFamilyUser ? authorizedFamilyPatient?.id : (user?.role==='PATIENT'?user.id:undefined);
  const effectivePatientName = isFamilyUser
    ? authorizedFamilyPatient?.name
    : (user?.role === 'PATIENT' ? (user?.name || 'yourself') : route.params?.targetPatientName);

  // Search & Filter State
  const [query, setQuery] = useState('');
  const [activePill, setActivePill] = useState('all');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [filterModalVisible, setFilterModalVisible] = useState(false);

  // Results & Pagination State
  const [caregivers, setCaregivers] = useState<CaregiverListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const requestSeq=useRef(0);
  const inFlight=useRef(false);

  // Active filter count (excluding defaults)
  const activeFilterCount =
    (filters.sortBy !== 'newest' ? 1 : 0) +
    (filters.role && filters.role !== 'All' ? 1 : 0) +
    (filters.city ? 1 : 0) +
    (filters.dementiaExperience ? 1 : 0) +
    (filters.minExperienceYears ? 1 : 0) +
    (filters.maxHourlyRate ? 1 : 0) +
    filters.capabilities.length +
    filters.specializations.length +
    filters.languages.length +
    filters.availability.length +
    (activePill !== 'all' ? 1 : 0);

  // Build effective filter payload combining modal filters & quick pill
  const getEffectiveOptions = useCallback(
    (pageNum: number) => {
      let role = filters.role;
      let dementiaExperience = filters.dementiaExperience;
      let availability = [...filters.availability];
      let sortBy = filters.sortBy;

      if (activePill === 'new') {
        sortBy = 'newest';
      } else if (activePill === 'dementia') {
        dementiaExperience = true;
      } else if (activePill === 'nurse') {
        role = 'NURSE_CLINICAL';
      } else if (activePill === 'elder') {
        role = 'GERIATRIC_CAREGIVER';
      } else if (activePill === 'day') {
        if (!availability.includes('DAY_SHIFT')) availability.push('DAY_SHIFT');
      } else if (activePill === 'overnight') {
        if (!availability.includes('OVERNIGHT')) availability.push('OVERNIGHT');
      }

      return {
        search: query.trim() || undefined,
        role: role && role !== 'All' ? role : undefined,
        city: filters.city || undefined,
        dementiaExperience: dementiaExperience || undefined,
        minExperienceYears: filters.minExperienceYears,
        maxHourlyRate: filters.maxHourlyRate,
        capabilities: filters.capabilities.length > 0 ? filters.capabilities : undefined,
        specializations: filters.specializations.length > 0 ? filters.specializations : undefined,
        languages: filters.languages.length > 0 ? filters.languages : undefined,
        availability: availability.length > 0 ? availability : undefined,
        sortBy,
        targetPatientId: effectivePatientId,
        page: pageNum,
        limit: 15,
      };
    },
    [query, activePill, filters, effectivePatientId],
  );

  // Fetch list
  const loadCaregivers = useCallback(
    async (pageNum: number, isRefresh = false) => {
      const requestId=++requestSeq.current;
      inFlight.current=true;
      if (!canDiscoverCaregivers) {
        inFlight.current=false;
        setRefreshing(false);
        if (isFamilyUser && isFamilyLoading) {
          setLoading(true);
          return;
        }
        setLoading(false);
        setCaregivers([]);
        setTotalCount(0);
        setError(
          isFamilyUser
            ? t('marketplace:discoveryScreen.familyPermError')
            : t('marketplace:discoveryScreen.patientManagedError'),
        );
        return;
      }
      if (!effectivePatientId) {
        inFlight.current=false;
        setRefreshing(false);
        if (isFamilyLoading) {
          setLoading(true);
          return;
        }
        setLoading(false);
        setCaregivers([]);
        setError(t('marketplace:discoveryScreen.linkedPatientError'));
        return;
      }

      if (pageNum === 1) {
        if (!isRefresh) setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);

      try {
        const options = getEffectiveOptions(pageNum);
        const result = await fetchCaregiversDiscovery(options);

        if(requestId!==requestSeq.current)return;
        if (pageNum === 1) {
          setCaregivers(result.caregivers);
        } else {
          setCaregivers((prev) => [...prev, ...result.caregivers]);
        }

        setPage(result.pagination.page);
        setHasMore(result.pagination.hasMore);
        setTotalCount(result.pagination.total);
      } catch (err: any) {
        if(requestId!==requestSeq.current)return;
        setError(translateApiError(err, t, 'marketplace:discoveryScreen.loadErrorDefault'));
      } finally {
        if(requestId===requestSeq.current){inFlight.current=false;setLoading(false);setLoadingMore(false);setRefreshing(false);}
      }
    },
    [getEffectiveOptions, isFamilyUser, effectivePatientId, isFamilyLoading, canDiscoverCaregivers, t],
  );

  // Debounced search / filter change trigger
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    setLoading(true);
    setCaregivers([]);
    debounceTimer.current = setTimeout(() => {
      void loadCaregivers(1);
    }, 280);

    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      requestSeq.current++;inFlight.current=false;
    };
  }, [loadCaregivers]);

  const handleRefresh = () => {
    setRefreshing(true);
    void loadCaregivers(1, true);
  };

  const handleEndReached = () => {
    if (!loading && !loadingMore && hasMore && !inFlight.current) {
      void loadCaregivers(page + 1);
    }
  };

  const handleSelectCaregiver = (caregiver: CaregiverListing) => {
    if(!effectivePatientId)return;
    navigation.navigate('CaregiverProfileScreen', {
      caregiver,
      caregiverId: caregiver.id,
      targetPatientId: effectivePatientId,
      targetPatientName: effectivePatientName,
    });
  };

  const handlePillPress = (key: string) => {
    setActivePill((prev) => (prev === key ? 'all' : key));
  };

  const handleResetAll = () => {
    setQuery('');
    setActivePill('all');
    setFilters(DEFAULT_FILTERS);
  };

  return <ScreenContainer edges={['top','bottom','left','right']} style={{backgroundColor:p.bg,paddingHorizontal:0,paddingVertical:0}}>
    <View className="gap-3 px-4 py-3">
      <Pressable onPress={()=>navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common:actions.back')} className="self-start min-h-[44px] flex-row items-center gap-2"><Ionicons name="chevron-back" size={24} color={p.accent}/><RText p={p} bold color={p.accent}>{t('common:actions.back')}</RText></Pressable>
      <View className="gap-1"><RText p={p} bold size={27}>{t('marketplace:discoveryScreen.findCaregiverTitle')}</RText>{effectivePatientName?<RText p={p} muted>{isFamilyUser?t('marketplace:discoveryScreen.forPatient',{name:effectivePatientName}):t('marketplace:discoveryScreen.forYourself')}</RText>:null}</View>
      <View className="flex-row items-center gap-2"><View className="flex-1 flex-row items-center gap-2 min-h-[54px] rounded-[14px] border px-3" style={{backgroundColor:p.surface,borderColor:p.border}}><Feather name="search" size={20} color={p.muted}/><TextInput className="flex-1 py-3 font-inter-regular text-[15px]" style={{color:p.ink}} placeholder={t('marketplace:discoveryScreen.searchPlaceholderShort')} placeholderTextColor={p.muted} accessibilityLabel={t('marketplace:discoveryScreen.searchA11y')} value={query} onChangeText={setQuery} autoCorrect={false}/>{query?<Pressable accessibilityRole="button" accessibilityLabel={t('marketplace:discoveryScreen.clearSearchA11y')} onPress={()=>setQuery('')} className="min-h-[44px] w-10 items-center justify-center"><Ionicons name="close-circle-outline" color={p.muted} size={22}/></Pressable>:null}</View><Pressable onPress={()=>setFilterModalVisible(true)} accessibilityRole="button" accessibilityLabel={t('marketplace:discoveryScreen.openFiltersA11y')} className="h-[54px] w-[54px] rounded-[14px] items-center justify-center" style={{backgroundColor:p.soft}}><Ionicons name="options-outline" color={p.accent} size={25}/>{activeFilterCount>0?<View className="absolute top-1 right-1 rounded-full px-1" style={{backgroundColor:p.primary}}><RText p={p} color="#FFFFFF" size={10}>{activeFilterCount}</RText></View>:null}</Pressable></View>
      {effectivePatientId?<RButton p={p} secondary icon="storefront-outline" label={t('marketplace:discoveryScreen.browseServicesBtn')} onPress={()=>navigation.navigate('CareServicesDiscoveryScreen',{targetPatientId:effectivePatientId,targetPatientName:effectivePatientName})}/>:null}
      {filters.city?<RText p={p} muted size={13}>{t('marketplace:discoveryScreen.serviceAreaPrefix',{city:filters.city})}</RText>:null}
    </View>
    <View><FlatList horizontal keyboardShouldPersistTaps="handled" data={QUICK_PILLS} keyExtractor={item=>item.key} showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:16,paddingBottom:12,gap:8}} renderItem={({item})=><Pressable accessibilityRole="button" accessibilityState={{selected:activePill===item.key}} onPress={()=>handlePillPress(item.key)} className="min-h-[44px] justify-center px-4 rounded-full border" style={{backgroundColor:activePill===item.key?p.soft:p.surface,borderColor:activePill===item.key?p.accent:p.border}}><RText p={p} bold={activePill===item.key} size={13}>{t(`marketplace:discoveryScreen.pills.${item.key}` as any,{defaultValue:item.label})}</RText></Pressable>}/></View>
    <View className="px-4 flex-row items-center justify-between gap-2">{!loading&&!error?<RText p={p} muted size={13}>{t('marketplace:discoveryScreen.matchingProfiles',{count:totalCount})}</RText>:<View/>}{activeFilterCount>0||query?<Pressable onPress={handleResetAll} className="min-h-[44px] justify-center"><RText p={p} color={p.accent} size={13} bold>{t('common:actions.reset')}</RText></Pressable>:null}</View>
    {loading?<View className="flex-1 items-center justify-center gap-3"><ActivityIndicator color={p.accent}/><RText p={p} muted>{t('marketplace:discoveryScreen.findingLoading')}</RText></View>:error||caregivers.length===0?<View className="flex-1 px-4 pt-3"><RCard p={p}><RIcon p={p} icon={error?'alert-circle-outline':'search-outline'} size={52}/><RText p={p} bold size={20}>{error?t('marketplace:discoveryScreen.searchUnavailableTitle'):t('marketplace:discovery.emptyTitle')}</RText><RText p={p} muted>{error||t('marketplace:discoveryScreen.tryDifferentFilters')}</RText><RButton p={p} secondary label={error?t('common:actions.tryAgain'):t('marketplace:discoveryScreen.resetSearchBtn')} onPress={error?()=>void loadCaregivers(1):handleResetAll}/></RCard></View>:<FlatList keyboardShouldPersistTaps="handled" data={caregivers} keyExtractor={item=>item.id} renderItem={({item})=><CaregiverCard caregiver={item} onPress={handleSelectCaregiver} targetPatientName={effectivePatientName}/>} contentContainerStyle={{padding:16,gap:12,paddingBottom:28}} showsVerticalScrollIndicator={false} onEndReached={handleEndReached} onEndReachedThreshold={0.4} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={p.accent} colors={[p.primary]}/>} ListFooterComponent={loadingMore?<ActivityIndicator color={p.accent}/>:null}/>}
    <DiscoveryFilterModal visible={filterModalVisible} filters={filters} onClose={()=>setFilterModalVisible(false)} onApply={newFilters=>{setFilters(newFilters);setPage(1);}} onReset={()=>{setFilters(DEFAULT_FILTERS);setPage(1);}}/>
  </ScreenContainer>;
};
