import { Router } from 'express';

export const RELEASE_VERSION = '1.0.0';
export const RELEASE_TAG = `v${RELEASE_VERSION}`;
export const GITHUB_RELEASE_API_URL = `https://api.github.com/repos/mcaskey/alpinesync/releases/tags/${RELEASE_TAG}`;
export const ANDROID_ASSET_NAME = 'AlpineSync-android.apk';
export const IOS_ASSET_NAME = 'AlpineSync-ios.ipa';
export const ANDROID_RELEASE_URL = `https://github.com/mcaskey/alpinesync/releases/download/${RELEASE_TAG}/${ANDROID_ASSET_NAME}`;
export const IOS_RELEASE_URL = `https://github.com/mcaskey/alpinesync/releases/download/${RELEASE_TAG}/${IOS_ASSET_NAME}`;
export const IOS_MOBILECONFIG_PATH = '/downloads/AlpineSync-iOS.mobileconfig';

const CACHE_TTL_MS = 5 * 60 * 1000;

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
  digest?: string | null;
  updated_at?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export interface DownloadAssetInfo {
  fileName: string;
  url: string;
  sizeBytes: number | null;
  sha256: string | null;
  published: boolean;
}

export interface DownloadsManifest {
  version: string;
  tag: string;
  releaseUrl: string;
  publishedAt: string | null;
  cachedAtMs: number;
  android: DownloadAssetInfo & {
    packageFormat: 'apk';
  };
  ios: DownloadAssetInfo & {
    packageFormat: 'ipa';
    mobileconfigPath: string;
  };
}

interface CacheEntry {
  manifest: DownloadsManifest;
  expiresAtMs: number;
}

let cachedManifest: CacheEntry | null = null;

export function resetDownloadsCache(): void {
  cachedManifest = null;
}

function buildFallbackManifest(nowMs = Date.now()): DownloadsManifest {
  return {
    version: RELEASE_VERSION,
    tag: RELEASE_TAG,
    releaseUrl: `https://github.com/mcaskey/alpinesync/releases/tag/${RELEASE_TAG}`,
    publishedAt: null,
    cachedAtMs: nowMs,
    android: {
      packageFormat: 'apk',
      fileName: ANDROID_ASSET_NAME,
      url: ANDROID_RELEASE_URL,
      sizeBytes: null,
      sha256: null,
      published: false,
    },
    ios: {
      packageFormat: 'ipa',
      fileName: IOS_ASSET_NAME,
      url: IOS_RELEASE_URL,
      sizeBytes: null,
      sha256: null,
      published: false,
      mobileconfigPath: IOS_MOBILECONFIG_PATH,
    },
  };
}

function normalizeDigest(digest: string | null | undefined): string | null {
  if (!digest || typeof digest !== 'string') return null;
  return digest.replace(/^sha256:/i, '').trim() || null;
}

export async function getDownloadsManifest(
  fetchImpl: typeof fetch = fetch,
): Promise<DownloadsManifest> {
  const nowMs = Date.now();
  if (cachedManifest && cachedManifest.expiresAtMs > nowMs) {
    return cachedManifest.manifest;
  }

  const manifest = buildFallbackManifest(nowMs);
  try {
    const response = await fetchImpl(GITHUB_RELEASE_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'AlpineSync-Server/1.0',
      },
      signal: AbortSignal.timeout(3500),
    });

    if (response.ok) {
      const data = (await response.json()) as GitHubReleaseResponse;
      if (data.html_url) {
        manifest.releaseUrl = data.html_url;
      }
      if (data.published_at) {
        manifest.publishedAt = data.published_at;
      }

      const assets = Array.isArray(data.assets) ? data.assets : [];
      const apkAsset = assets.find((a) => a.name === ANDROID_ASSET_NAME);
      if (apkAsset) {
        manifest.android = {
          packageFormat: 'apk',
          fileName: apkAsset.name,
          url: apkAsset.browser_download_url || ANDROID_RELEASE_URL,
          sizeBytes:
            typeof apkAsset.size === 'number' ? apkAsset.size : null,
          sha256: normalizeDigest(apkAsset.digest),
          published: true,
        };
      }

      const ipaAsset = assets.find((a) => a.name === IOS_ASSET_NAME);
      if (ipaAsset) {
        manifest.ios = {
          packageFormat: 'ipa',
          fileName: ipaAsset.name,
          url: ipaAsset.browser_download_url || IOS_RELEASE_URL,
          sizeBytes:
            typeof ipaAsset.size === 'number' ? ipaAsset.size : null,
          sha256: normalizeDigest(ipaAsset.digest),
          published: true,
          mobileconfigPath: IOS_MOBILECONFIG_PATH,
        };
      }
    }
  } catch {
    // Graceful fallback when GitHub API is unreachable or release is not yet published
  }

  cachedManifest = {
    manifest,
    expiresAtMs: nowMs + CACHE_TTL_MS,
  };
  return manifest;
}

export function createDownloadsRouter(
  fetchImpl: typeof fetch = fetch,
): Router {
  const router = Router();

  router.get('/downloads', async (_req, res) => {
    const manifest = await getDownloadsManifest(fetchImpl);
    res.json(manifest);
  });

  router.get('/downloads/android', async (_req, res) => {
    const manifest = await getDownloadsManifest(fetchImpl);
    res.redirect(302, manifest.android.url);
  });

  router.get('/downloads/ios', async (_req, res) => {
    const manifest = await getDownloadsManifest(fetchImpl);
    res.redirect(302, manifest.ios.url);
  });

  return router;
}
