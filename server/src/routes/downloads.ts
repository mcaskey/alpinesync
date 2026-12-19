import { Router } from 'express';

export const RELEASE_VERSION = process.env.ALPINESYNC_RELEASE_VERSION || '1.5.0';
export const RELEASE_TAG = `v${RELEASE_VERSION}`;
export const FALLBACK_LEGACY_TAG = 'v1.0.0';
export const GITHUB_REPO_SLUG = 'mcaskey/alpinesync';
export const GITHUB_LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases/latest`;
export const GITHUB_RELEASE_API_URL = GITHUB_LATEST_RELEASE_API_URL;
export const ANDROID_ASSET_NAME = 'AlpineSync-android.apk';
export const IOS_ASSET_NAME = 'AlpineSync-ios.ipa';
export const ANDROID_RELEASE_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/download/${RELEASE_TAG}/${ANDROID_ASSET_NAME}`;
export const IOS_RELEASE_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases/download/${RELEASE_TAG}/${IOS_ASSET_NAME}`;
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
  version: string;
  fileName: string;
  filename: string;
  url: string;
  sizeBytes: number | null;
  sha256: string | null;
  published: boolean;
  available: boolean;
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
    mobileconfigUrl: string;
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

function buildAssetUrl(tag: string, assetName: string): string {
  return `https://github.com/${GITHUB_REPO_SLUG}/releases/download/${tag}/${assetName}`;
}

function buildFallbackManifest(
  nowMs = Date.now(),
  fallbackTag = RELEASE_TAG,
): DownloadsManifest {
  const version = fallbackTag.replace(/^v/i, '') || RELEASE_VERSION;
  return {
    version,
    tag: fallbackTag,
    releaseUrl: `https://github.com/${GITHUB_REPO_SLUG}/releases/tag/${fallbackTag}`,
    publishedAt: null,
    cachedAtMs: nowMs,
    android: {
      version,
      packageFormat: 'apk',
      fileName: ANDROID_ASSET_NAME,
      filename: ANDROID_ASSET_NAME,
      url: buildAssetUrl(fallbackTag, ANDROID_ASSET_NAME),
      sizeBytes: null,
      sha256: null,
      published: false,
      available: false,
    },
    ios: {
      version,
      packageFormat: 'ipa',
      fileName: IOS_ASSET_NAME,
      filename: IOS_ASSET_NAME,
      url: buildAssetUrl(fallbackTag, IOS_ASSET_NAME),
      sizeBytes: null,
      sha256: null,
      published: false,
      available: false,
      mobileconfigPath: IOS_MOBILECONFIG_PATH,
      mobileconfigUrl: IOS_MOBILECONFIG_PATH,
    },
  };
}

function normalizeDigest(digest: string | null | undefined): string | null {
  if (!digest || typeof digest !== 'string') return null;
  return digest.replace(/^sha256:/i, '').trim() || null;
}

async function fetchReleaseEndpoint(
  fetchImpl: typeof fetch,
  url: string,
): Promise<Response> {
  return fetchImpl(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'AlpineSync-Server/1.1',
    },
    signal: AbortSignal.timeout(3500),
  });
}

export async function getDownloadsManifest(
  fetchImpl: typeof fetch = fetch,
): Promise<DownloadsManifest> {
  const nowMs = Date.now();
  if (cachedManifest && cachedManifest.expiresAtMs > nowMs) {
    return cachedManifest.manifest;
  }

  const manifest = buildFallbackManifest(nowMs, RELEASE_TAG);
  try {
    let response = await fetchReleaseEndpoint(
      fetchImpl,
      GITHUB_LATEST_RELEASE_API_URL,
    );

    if (!response.ok && response.status === 404) {
      for (const candidateTag of [RELEASE_TAG, FALLBACK_LEGACY_TAG]) {
        const tagUrl = `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases/tags/${candidateTag}`;
        const candidateRes = await fetchReleaseEndpoint(fetchImpl, tagUrl);
        if (candidateRes.ok) {
          response = candidateRes;
          break;
        }
      }
    }

    if (response.ok) {
      const data = (await response.json()) as GitHubReleaseResponse;
      const resolvedTag =
        typeof data.tag_name === 'string' && data.tag_name.trim()
          ? data.tag_name.trim()
          : RELEASE_TAG;
      const resolvedVersion =
        resolvedTag.replace(/^v/i, '') || RELEASE_VERSION;

      manifest.tag = resolvedTag;
      manifest.version = resolvedVersion;
      manifest.releaseUrl =
        data.html_url ||
        `https://github.com/${GITHUB_REPO_SLUG}/releases/tag/${resolvedTag}`;
      if (data.published_at) {
        manifest.publishedAt = data.published_at;
      }

      const defaultAndroidUrl = buildAssetUrl(resolvedTag, ANDROID_ASSET_NAME);
      const defaultIosUrl = buildAssetUrl(resolvedTag, IOS_ASSET_NAME);
      manifest.android.version = resolvedVersion;
      manifest.android.url = defaultAndroidUrl;
      manifest.ios.version = resolvedVersion;
      manifest.ios.url = defaultIosUrl;

      const assets = Array.isArray(data.assets) ? data.assets : [];
      const apkAsset = assets.find((a) => a.name === ANDROID_ASSET_NAME);
      if (apkAsset) {
        manifest.android = {
          version: resolvedVersion,
          packageFormat: 'apk',
          fileName: apkAsset.name,
          filename: apkAsset.name,
          url: apkAsset.browser_download_url || defaultAndroidUrl,
          sizeBytes:
            typeof apkAsset.size === 'number' ? apkAsset.size : null,
          sha256: normalizeDigest(apkAsset.digest),
          published: true,
          available: true,
        };
      }

      const ipaAsset = assets.find((a) => a.name === IOS_ASSET_NAME);
      if (ipaAsset) {
        manifest.ios = {
          version: resolvedVersion,
          packageFormat: 'ipa',
          fileName: ipaAsset.name,
          filename: ipaAsset.name,
          url: ipaAsset.browser_download_url || defaultIosUrl,
          sizeBytes:
            typeof ipaAsset.size === 'number' ? ipaAsset.size : null,
          sha256: normalizeDigest(ipaAsset.digest),
          published: true,
          available: true,
          mobileconfigPath: IOS_MOBILECONFIG_PATH,
          mobileconfigUrl: IOS_MOBILECONFIG_PATH,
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
