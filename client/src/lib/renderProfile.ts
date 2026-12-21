export type RenderQualityProfile = 'auto' | 'ultra' | 'battery';

const RENDER_PROFILE_KEY = 'alpinesync:render_profile_v1';

export interface ResolvedRenderConfig {
  profile: RenderQualityProfile;
  pixelRatio: number;
  maxTileCacheSize: number;
  maxTileCacheZoomLevels: number;
  terrainLod: [number, number];
  enable3DBuildings: boolean;
  fineContours: boolean;
}

export function loadRenderProfile(): RenderQualityProfile {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(RENDER_PROFILE_KEY);
    if (raw === 'auto' || raw === 'ultra' || raw === 'battery') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto';
}

export function saveRenderProfile(profile: RenderQualityProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RENDER_PROFILE_KEY, profile);
  } catch {
    // Ignore storage errors
  }
}

export function resolveRenderConfig(
  profile: RenderQualityProfile,
  env: {
    devicePixelRatio?: number;
    isNativeOrMobile?: boolean;
    saveData?: boolean;
  } = {},
): ResolvedRenderConfig {
  const rawDpr =
    typeof env.devicePixelRatio === 'number' && Number.isFinite(env.devicePixelRatio)
      ? Math.max(1, env.devicePixelRatio)
      : typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? Math.max(1, window.devicePixelRatio)
        : 1;
  const saveData = Boolean(env.saveData);
  const isNativeOrMobile = Boolean(env.isNativeOrMobile);

  if (profile === 'battery') {
    return {
      profile,
      pixelRatio: Math.min(rawDpr, 1.5),
      maxTileCacheSize: 90,
      maxTileCacheZoomLevels: 3,
      terrainLod: [4.2, 2.1],
      enable3DBuildings: false,
      fineContours: false,
    };
  }

  if (profile === 'ultra') {
    return {
      profile,
      pixelRatio: Math.min(rawDpr, 3.0),
      maxTileCacheSize: 240,
      maxTileCacheZoomLevels: 5,
      terrainLod: [2.8, 3.2],
      enable3DBuildings: true,
      fineContours: true,
    };
  }

  // 'auto' balances crisp 120Hz ProMotion / Retina detail with zero thermal throttling
  return {
    profile: 'auto',
    pixelRatio: saveData ? Math.min(rawDpr, 1.5) : Math.min(rawDpr, isNativeOrMobile ? 2.25 : 2.0),
    maxTileCacheSize: 160,
    maxTileCacheZoomLevels: 4,
    terrainLod: [3.2, 2.7],
    enable3DBuildings: !saveData,
    fineContours: true,
  };
}
