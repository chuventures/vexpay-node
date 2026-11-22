import { VexPayConfigurationError } from './errors';
import { VERSION } from './version';

/** Identifies an integration built on the SDK (sent in `VexPay-Client` and the User-Agent). */
export interface AppInfo {
  /** Lowercase letters, digits, `.`, `_`, `-`; up to 40 characters (e.g. `acme-store`). */
  name: string;
  /** Up to 32 characters of `0-9 A-Z a-z . + -` (e.g. `2.1.0`). */
  version?: string;
}

const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,32}$/;

/** Validates app info at construction time; returns a normalized copy. */
export function validateAppInfo(appInfo: AppInfo | undefined): AppInfo | undefined {
  if (appInfo === undefined) return undefined;
  if (!appInfo || typeof appInfo !== 'object' || typeof appInfo.name !== 'string' || !NAME_RE.test(appInfo.name)) {
    throw new VexPayConfigurationError(
      'appInfo.name must be 1–40 lowercase letters, digits, ".", "_" or "-", starting with a letter or digit.',
    );
  }
  if (appInfo.version !== undefined && (typeof appInfo.version !== 'string' || !VERSION_RE.test(appInfo.version))) {
    throw new VexPayConfigurationError('appInfo.version must be 1–32 characters of 0-9, A-Z, a-z, ".", "+" or "-".');
  }
  return appInfo.version === undefined ? { name: appInfo.name } : { name: appInfo.name, version: appInfo.version };
}

function nodeVersion(): string | undefined {
  const v = typeof process !== 'undefined' ? process.versions?.node : undefined;
  return typeof v === 'string' && VERSION_RE.test(v) ? v : undefined;
}

/** The `VexPay-Client` header value: analytics only, never used for auth. */
export function clientHeader(appInfo?: AppInfo): string {
  const runtimeVersion = nodeVersion();
  return JSON.stringify({
    sdk: 'vexpay-node',
    sdkVersion: VERSION,
    ...(runtimeVersion ? { runtime: 'node', runtimeVersion } : {}),
    ...(appInfo ? { app: appInfo } : {}),
  });
}

export function userAgent(appInfo?: AppInfo): string {
  const runtimeVersion = nodeVersion();
  const runtime = runtimeVersion ? ` node/v${runtimeVersion}` : '';
  const app = appInfo ? ` ${appInfo.name}${appInfo.version ? `/${appInfo.version}` : ''}` : '';
  return `vexpay-node/${VERSION}${runtime}${app}`;
}
