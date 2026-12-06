import apiClient from './apiClient';
import type { ApiSuccessEnvelope, MarketplaceProfileData, CaregiverVisibilityPatchRequest, CaregiverServiceDTO, CaregiverServiceUpsertRequest, CaregiverAvailabilityDTO, PutAvailabilityRequest, CareRequirementUpsertRequest, CareRequirementOwnerDTO, RequirementsResult, OpportunityPublicDTO, Pagination, ReportReasonCode, ReportTargetType, ServiceDiscoveryResult } from '../types/marketplace.types';
async function read<T>(path: string, params?: Record<string, unknown>): Promise<T> {
    const { data } = await apiClient.get<ApiSuccessEnvelope<T>>(path, { params });
    return unwrap(data);
}
function unwrap<T>(response: ApiSuccessEnvelope<T>): T {
    if (response?.success !== true || response.data == null)
        throw new Error('Unexpected marketplace response. Please try again.');
    return response.data;
}
async function write<T>(method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown): Promise<T> {
    const { data } = await apiClient.request<ApiSuccessEnvelope<T>>({ method, url: path, data: body });
    if (data?.success !== true || !('data' in data))
        throw new Error('Unexpected marketplace response. Please try again.');
    return data.data;
}
function requireValue<T>(value: T | null | undefined, label: string): T {
    if (value == null)
        throw new Error(`Unexpected ${label} response.`);
    return value;
}
function requireArray<T>(value: T[] | null | undefined, label: string): T[] {
    if (!Array.isArray(value))
        throw new Error(`Unexpected ${label} response.`);
    return value;
}
function requirePagination(p: Pagination): Pagination {
    if (!p || !Number.isFinite(p.total) || !Number.isFinite(p.page) || typeof p.hasMore !== 'boolean')
        throw new Error('Unexpected pagination response.');
    return p;
}
const segment = (id: string) => encodeURIComponent(id);
const service = (id: string) => `/caregiver/services/${segment(id)}`;
const requirement = (id: string) => `/marketplace/requirements/${segment(id)}`;
const opportunity = (id: string) => `/marketplace/opportunities/${segment(id)}`;
export const marketplace = {
    discoverServices: async (params: Record<string, unknown>) => { const result = await read<{
        services: ServiceDiscoveryResult[];
        pagination: Pagination;
    }>('/care/discovery/services', params); requireArray(result.services, 'public services'); requirePagination(result.pagination); return result; },
    profile: async () => { const result = await read<MarketplaceProfileData>('/profiles/caregiver/me'); if (typeof result.profile?.userId !== 'string' || typeof result.readiness?.isEligibleForDirectory !== 'boolean')
        throw new Error('Unexpected self profile response.'); requireArray(result.services, 'services'); return result; },
    visibility: (body: CaregiverVisibilityPatchRequest) => write<unknown>('patch', '/profiles/caregiver/visibility', body),
    services: async () => requireArray((await read<{
        services: CaregiverServiceDTO[];
    }>('/caregiver/services/me', { includeArchived: false })).services, 'services'),
    service: async (id: string) => requireValue((await read<{
        service: CaregiverServiceDTO;
    }>(service(id))).service, 'service'),
    saveService: async (body: CaregiverServiceUpsertRequest, id?: string) => requireValue((await write<{
        service: CaregiverServiceDTO;
    }>(id ? 'patch' : 'post', id ? service(id) : '/caregiver/services', body))?.service, 'service'),
    publishService: (id: string, isPublished: boolean) => write<unknown>('post', `${service(id)}/publish`, { isPublished }),
    archiveService: (id: string) => write<unknown>('delete', service(id)),
    availability: async () => requireValue((await read<{
        availability: CaregiverAvailabilityDTO;
    }>('/caregiver/availability/me')).availability, 'availability'),
    saveAvailability: async (body: PutAvailabilityRequest) => requireValue((await write<{
        availability: CaregiverAvailabilityDTO;
    }>('put', '/caregiver/availability/me', body))?.availability, 'availability'),
    requirements: async (patientId: string) => { const result = await read<RequirementsResult>('/marketplace/requirements/my', { patientId }); requireArray(result.requirements, 'requirements'); return result; },
    requirement: async (id: string) => requireValue((await read<{
        requirement: CareRequirementOwnerDTO;
    }>(requirement(id))).requirement, 'requirement'),
    saveRequirement: async (body: CareRequirementUpsertRequest, id?: string) => requireValue((await write<{
        requirement: CareRequirementOwnerDTO;
    }>(id ? 'patch' : 'post', id ? requirement(id) : '/marketplace/requirements', body))?.requirement, 'requirement'),
    publishRequirement: (id: string) => write<unknown>('post', `${requirement(id)}/publish`, { publicVisibilityConsent: true }),
    pauseRequirement: (id: string) => write<unknown>('post', `${requirement(id)}/pause`, {}),
    closeRequirement: (id: string) => write<unknown>('post', `${requirement(id)}/close`, { status: 'CLOSED', closedReason: 'NO_LONGER_NEEDED' }),
    opportunities: async (params: Record<string, unknown>, saved = false) => { const result = await read<{
        opportunities: OpportunityPublicDTO[];
        pagination: Pagination;
    }>(`/marketplace/opportunities${saved ? '/saved' : ''}`, params); requireArray(result.opportunities, 'opportunities'); requirePagination(result.pagination); return result; },
    opportunity: async (id: string) => requireValue((await read<{
        opportunity: OpportunityPublicDTO;
    }>(opportunity(id))).opportunity, 'opportunity'),
    bookmark: (id: string, save: boolean) => write<unknown>(save ? 'post' : 'delete', `${opportunity(id)}/save`, save ? {} : undefined),
    report: (targetType: ReportTargetType, targetId: string, reasonCode: ReportReasonCode) => write<unknown>('post', '/marketplace/reports', { targetType, targetId, reasonCode }),
};
export function marketplaceError(error: unknown): string {
    const e = error as {
        response?: {
            data?: {
                error?: {
                    message?: string;
                };
            };
        };
        message?: string;
    };
    return e?.response?.data?.error?.message || e?.message || 'Could not complete this action. Please try again.';
}
