export interface AppVersionParts {
  major: number;
  minor: number;
}

/**
 * Custom Ringtone Studio versioning scheme:
 * - Automatically bumped to R.S.V.1.21 for this update.
 * - Each future update increments `minor` by 1 (e.g. 1.21 -> 1.22 -> ... -> 1.100).
 * - After minor reaches 100, the next update rolls over to the next major (1.100 -> 2.0 -> ... -> 2.100 -> 3.0).
 */
export const CURRENT_APP_VERSION: AppVersionParts = {
  major: 1,
  minor: 22,
};

export function formatAppVersion(parts: AppVersionParts = CURRENT_APP_VERSION): string {
  return `R.S.V.${parts.major}.${parts.minor}`;
}

export function getNextAppVersion(parts: AppVersionParts = CURRENT_APP_VERSION): AppVersionParts {
  if (parts.minor >= 100) {
    return { major: parts.major + 1, minor: 0 };
  }
  return { major: parts.major, minor: parts.minor + 1 };
}

export const APP_VERSION_LABEL = formatAppVersion(CURRENT_APP_VERSION);
