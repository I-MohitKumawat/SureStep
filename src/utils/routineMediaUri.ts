/**
 * SureStep — src/utils/routineMediaUri.ts
 *
 * Strict origin and path validation for private patient routine instruction media.
 * Guarantees Firebase ID tokens and authenticated Axios requests are NEVER
 * attached to arbitrary external origins, protocol-relative URLs, local device
 * draft URIs, or deprecated public `/uploads/` paths.
 */

export type RoutineImageUriKind =
  | 'empty'
  | 'local'
  | 'authorized-media'
  | 'public-external'
  | 'blocked';

export interface RoutineImageUriClassification {
  kind: RoutineImageUriKind;
  resolvedUrl: string;
  /** Relative API request path (from API base) when kind === 'authorized-media'. */
  apiRelativePath: string | null;
  requiresAuth: boolean;
}

const LOCAL_DRAFT_PREFIXES = [
  'file://',
  'content://',
  'ph://',
  'assets-library://',
  'blob:',
  'data:image/',
];

const UUID_PART = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ROUTINE_MEDIA_PATH_RE = new RegExp(
  `^\\/patients\\/${UUID_PART}\\/routines\\/media\\/${UUID_PART}$`,
  'i',
);
const MEMORY_MEDIA_PATH_RE = new RegExp(
  `^\\/patients\\/${UUID_PART}\\/memories\\/media\\/${UUID_PART}$`,
  'i',
);

export type ProtectedMediaScope = 'routine' | 'memory';

export function isLocalRoutineMediaDraftUri(uri: string): boolean {
  const lower = uri.trim().toLowerCase();
  return LOCAL_DRAFT_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function parseApiBaseUrl(apiBaseUrl: string): {
  origin: string;
  basePath: string;
} {
  const trimmed = apiBaseUrl.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return {
      origin: parsed.origin,
      basePath,
    };
  } catch {
    return {
      origin: '',
      basePath: '/api/v1',
    };
  }
}

function stripBasePathPrefix(pathname: string, basePath: string): string {
  const cleanPath = pathname.replace(/\/+$/, '');
  if (basePath && cleanPath.toLowerCase().startsWith(`${basePath.toLowerCase()}/`)) {
    return cleanPath.slice(basePath.length);
  }
  return cleanPath;
}

export function classifyProtectedMediaUri(
  uri: string | null | undefined,
  apiBaseUrl: string,
  scope: ProtectedMediaScope,
): RoutineImageUriClassification {
  const pathPattern = scope === 'memory' ? MEMORY_MEDIA_PATH_RE : ROUTINE_MEDIA_PATH_RE;
  const rawUri = (uri ?? '').trim();
  if (!rawUri) {
    return { kind: 'empty', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  if (isLocalRoutineMediaDraftUri(rawUri)) {
    return { kind: 'local', resolvedUrl: rawUri, apiRelativePath: null, requiresAuth: false };
  }

  const lower = rawUri.toLowerCase();
  if (
    rawUri.startsWith('//') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:')
  ) {
    return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  const { origin: trustedOrigin, basePath } = parseApiBaseUrl(apiBaseUrl);
  const isHttp = lower.startsWith('http://') || lower.startsWith('https://');

  if (isHttp) {
    let parsed: URL;
    try {
      parsed = new URL(rawUri);
    } catch {
      return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
    }

    // Reject embedded credentials in URL (e.g. https://trusted@evil.com)
    if (parsed.username || parsed.password) {
      return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
    }

    if (parsed.pathname.includes('/uploads/')) {
      return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
    }

    const strippedPath = stripBasePathPrefix(parsed.pathname, basePath);
    if (
      Boolean(trustedOrigin) &&
      parsed.origin === trustedOrigin &&
      pathPattern.test(strippedPath)
    ) {
      const apiRelativePath = `${strippedPath}${parsed.search}`;
      return {
        kind: 'authorized-media',
        resolvedUrl: `${trustedOrigin}${basePath}${apiRelativePath}`,
        apiRelativePath,
        requiresAuth: true,
      };
    }

    return {
      kind: 'public-external',
      resolvedUrl: parsed.toString(),
      apiRelativePath: null,
      requiresAuth: false,
    };
  }

  // Relative URL path
  if (!trustedOrigin) {
    return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  const normalizedRel = rawUri.startsWith('/') ? rawUri : `/${rawUri}`;
  if (normalizedRel.startsWith('//')) {
    return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  const candidatePath =
    basePath && normalizedRel.toLowerCase().startsWith(`${basePath.toLowerCase()}/`)
      ? `${trustedOrigin}${normalizedRel}`
      : `${trustedOrigin}${basePath}${normalizedRel}`;

  let resolved: URL;
  try {
    resolved = new URL(candidatePath);
  } catch {
    return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  if (
    resolved.origin !== trustedOrigin ||
    resolved.username ||
    resolved.password ||
    resolved.pathname.includes('/uploads/')
  ) {
    return { kind: 'blocked', resolvedUrl: '', apiRelativePath: null, requiresAuth: false };
  }

  const strippedPath = stripBasePathPrefix(resolved.pathname, basePath);
  if (pathPattern.test(strippedPath)) {
    const apiRelativePath = `${strippedPath}${resolved.search}`;
    return {
      kind: 'authorized-media',
      resolvedUrl: resolved.toString(),
      apiRelativePath,
      requiresAuth: true,
    };
  }

  // Other same-origin API resource without private routine/memory media auth scope
  return {
    kind: 'public-external',
    resolvedUrl: resolved.toString(),
    apiRelativePath: null,
    requiresAuth: false,
  };
}

/**
 * Classifies a routine image URI against the configured API origin & base path.
 * Only same-origin URLs whose normalized pathname matches
 * `<basePath>/patients/<uuid>/routines/media/<uuid>` (with no userinfo or `/uploads/`)
 * ever receive `requiresAuth: true`.
 */
export function classifyRoutineImageUri(
  uri: string | null | undefined,
  apiBaseUrl: string,
): RoutineImageUriClassification {
  return classifyProtectedMediaUri(uri, apiBaseUrl, 'routine');
}

export function classifyMemoryMediaUri(
  uri: string | null | undefined,
  apiBaseUrl: string,
): RoutineImageUriClassification {
  return classifyProtectedMediaUri(uri, apiBaseUrl, 'memory');
}

/** Checks whether an Axios request target is strictly same-origin with `apiBaseUrl`. */
export function isTrustedApiRequestTarget(
  url: string | undefined,
  baseUrl: string | undefined,
  apiBaseUrl: string,
): boolean {
  const { origin: trustedOrigin } = parseApiBaseUrl(apiBaseUrl);
  if (!trustedOrigin) return false;

  const target = (url ?? '').trim();
  if (target.startsWith('//')) return false;

  if (target.toLowerCase().startsWith('http://') || target.toLowerCase().startsWith('https://')) {
    try {
      const parsed = new URL(target);
      return !parsed.username && !parsed.password && parsed.origin === trustedOrigin;
    } catch {
      return false;
    }
  }

  const effectiveBase = (baseUrl ?? apiBaseUrl).trim();
  if (!effectiveBase) return false;
  try {
    const baseParsed = new URL(effectiveBase);
    return baseParsed.origin === trustedOrigin;
  } catch {
    return false;
  }
}
