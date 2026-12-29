/**
 * What an update check reads from GitHub, kept free of Electron so it can be
 * tested on its own: which release is newer than the running app, and which
 * of its installers this machine takes. updates.ts does the fetching,
 * downloading and installing.
 *
 * Releases come from this repository only (Yahel0506/Auden-PC), and only its
 * own Auden installers are taken: BitChord, which this app comes from, has the
 * same file names but for the first word, and would replace Auden.
 */

export const UPDATE_REPO = 'Yahel0506/Auden-PC';
export const LATEST_RELEASE_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
/** Newest first, pre-releases included: what a beta follows, since "latest" skips them. */
export const RELEASES_API = `https://api.github.com/repos/${UPDATE_REPO}/releases?per_page=30`;
export const RELEASES_PAGE = `https://github.com/${UPDATE_REPO}/releases/latest`;
const DOWNLOADS = `https://github.com/${UPDATE_REPO}/releases/download/`;

/** The installer this machine takes from a release. */
export interface UpdateAsset {
  name: string;
  url: string;
  size: number | null;
  /** SHA-256 GitHub published for the file, without the `sha256:` prefix. */
  sha256: string | null;
}

/** How this copy of the app was installed, which decides the installer it takes. */
export type InstallKind = 'nsis' | 'dmg' | 'appimage' | 'deb' | 'rpm' | 'other';

/** What a Linux copy of the app can tell of itself (updates.ts asks). */
export interface LinuxClues {
  /** Runs from an AppImage. */
  appImage: boolean;
  /** Which of the system's package databases has the app's own file: the one that installed it. */
  ownedBy: 'rpm' | 'deb' | null;
  /** /etc/os-release, for a copy no package manager knows (one unpacked by hand). */
  osRelease: string;
}

/**
 * The kind of package this Linux copy takes. 0.2.0 took the .deb for everything but an AppImage, so a Fedora was offered
 * one it can't install. A system that takes neither package has none: the dialog sends it to the release page.
 */
export function linuxInstallKind({ appImage, ownedBy, osRelease }: LinuxClues): InstallKind {
  if (appImage) return 'appimage';
  if (ownedBy) return ownedBy;
  const names = [...osRelease.matchAll(/^(?:ID|ID_LIKE)=(.*)$/gm)].flatMap((m) => m[1]!.replace(/["']/g, '').toLowerCase().split(/\s+/));
  if (names.some((n) => ['fedora', 'rhel', 'centos', 'mageia'].includes(n) || /suse/.test(n))) return 'rpm';
  if (names.some((n) => ['debian', 'ubuntu'].includes(n))) return 'deb';
  return 'other';
}

export interface AvailableUpdate {
  /** The release's tag without its `v`, as GitHub shows it: `1.12`. */
  version: string;
  releaseUrl: string;
  /** The release's Markdown body, shown as "What's new". */
  notes: string | null;
  /** Null when the release has no installer for this machine: the dialog sends the user to the release page. */
  asset: UpdateAsset | null;
}

/** An app release is tagged by its version; a repository can publish other things too. */
const VERSION_TAG = /^v?\d+(\.\d+)*(-.+)?$/i;

const plain = (tag: string) => tag.trim().replace(/^v/i, '');

/** Whether this build is a beta (a `-suffix` in its version), which follows the betas after it unless told not to. */
export const followsBetas = (version: string) => version.includes('-');

function parseVersion(raw: string): { parts: number[]; suffix: string } {
  const value = plain(raw);
  const dash = value.indexOf('-');
  const base = dash >= 0 ? value.slice(0, dash) : value;
  return { parts: base.split('.').map((part) => Number.parseInt(part, 10) || 0), suffix: dash >= 0 ? value.slice(dash + 1) : '' };
}

/** Suffixes compared as runs of text and of digits, so that the digits count as numbers. */
function compareSuffixes(first: string, second: string): number {
  const runs = (suffix: string): string[] => suffix.toLowerCase().match(/\d+|[a-z]+/g) ?? [];
  const [a, b] = [runs(first), runs(second)];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const [x, y] = [a[i]!, b[i]!];
    if (x === y) continue;
    const order = /^\d/.test(x) && /^\d/.test(y) ? Number(x) - Number(y) : x < y ? -1 : 1;
    if (order !== 0) return order;
  }
  return a.length - b.length;
}

function compareVersions(first: string, second: string): number {
  const a = parseVersion(first);
  const b = parseVersion(second);
  for (let i = 0; i < Math.max(a.parts.length, b.parts.length); i++) {
    const order = (a.parts[i] ?? 0) - (b.parts[i] ?? 0);
    if (order !== 0) return order;
  }
  if (!a.suffix || !b.suffix) return Number(!a.suffix) - Number(!b.suffix);
  return compareSuffixes(a.suffix, b.suffix);
}

/**
 * Whether [latest] is newer than [current], as on Android: numeric and dot-separated, so 1.10 outranks 1.9 and 1.11 equals
 * 1.11.0. Of the same numbers the plain release outranks every `-betaN`, and between two betas the later one wins, beta10
 * over beta9 (AUD-67).
 */
export function isNewer(latest: string, current: string): boolean {
  return compareVersions(latest, current) > 0;
}

/** Of the [releases] listed, the one with the highest app version, which may not be the one published last. */
export function highestRelease(releases: unknown): unknown {
  if (!Array.isArray(releases)) return null;
  return (releases as { draft?: unknown; tag_name?: unknown }[])
    .filter((r) => r && r.draft !== true && typeof r.tag_name === 'string' && VERSION_TAG.test(r.tag_name.trim()))
    .reduce<{ tag_name?: unknown } | null>((best, r) => (best && compareVersions(r.tag_name as string, best.tag_name as string) <= 0 ? best : r), null);
}

/** The release asset names CI writes (electron-builder.yml's artifactName), per install kind and CPU. */
function assetPatterns(kind: InstallKind, arch: string): RegExp[] {
  switch (kind) {
    case 'nsis':
      // x64 only; Windows on Arm runs it emulated.
      return [/-win-x64\.exe$/i];
    case 'dmg':
      // Apple silicon takes its own build first, and runs the Intel one under Rosetta.
      return arch === 'arm64' ? [/-mac-arm64\.dmg$/i, /-mac-x64\.dmg$/i] : [/-mac-x64\.dmg$/i];
    case 'appimage':
      return arch === 'x64' ? [/-linux-x86_64\.AppImage$/i] : [];
    case 'deb':
      return arch === 'x64' ? [/-linux-amd64\.deb$/i] : [];
    case 'rpm':
      return arch === 'x64' ? [/-linux-x86_64\.rpm$/i] : [];
    case 'other':
      return [];
  }
}

/** This machine's installer among a release's assets, or null. */
export function pickAsset(assets: unknown, kind: InstallKind, arch: string): UpdateAsset | null {
  if (!Array.isArray(assets)) return null;
  const uploaded = assets.flatMap((raw): UpdateAsset[] => {
    if (!raw || typeof raw !== 'object') return [];
    const asset = raw as Record<string, unknown>;
    if (typeof asset.name !== 'string' || typeof asset.browser_download_url !== 'string') return [];
    if (!asset.name.startsWith('Auden-') || !asset.browser_download_url.startsWith(DOWNLOADS)) return [];
    if (asset.state !== undefined && asset.state !== 'uploaded') return [];
    const digest = typeof asset.digest === 'string' ? asset.digest.replace(/^sha256:/, '') : null;
    return [
      {
        name: asset.name,
        url: asset.browser_download_url,
        size: typeof asset.size === 'number' ? asset.size : null,
        sha256: digest && /^[0-9a-f]{64}$/i.test(digest) ? digest.toLowerCase() : null,
      },
    ];
  });
  for (const pattern of assetPatterns(kind, arch)) {
    const match = uploaded.find((asset) => pattern.test(asset.name));
    if (match) return match;
  }
  return null;
}

/**
 * The update [release] (GitHub's `releases/latest` answer, or [highestRelease] of the list with [betas]) offers this app,
 * or null when it isn't newer than [currentVersion] or isn't a usable release.
 */
export function readRelease(release: unknown, currentVersion: string, kind: InstallKind, arch: string, betas = followsBetas(currentVersion)): AvailableUpdate | null {
  if (!release || typeof release !== 'object') return null;
  const r = release as Record<string, unknown>;
  if (r.draft === true || (r.prerelease === true && !betas)) return null;
  if (typeof r.tag_name !== 'string' || typeof r.html_url !== 'string') return null;
  const version = plain(r.tag_name);
  if (!/^\d/.test(version) || !isNewer(version, currentVersion)) return null;
  return {
    version,
    releaseUrl: r.html_url,
    notes: typeof r.body === 'string' && r.body.trim() ? r.body : null,
    asset: pickAsset(r.assets, kind, arch),
  };
}
