export const SETTINGS_SECTION_KEYS = ["account", "profile", "privacy", "security", "apps", "measurements", "preferences"] as const;

export type SettingsSectionKey = (typeof SETTINGS_SECTION_KEYS)[number];

export const SETTINGS_SECTION_IDS: Record<SettingsSectionKey, string> = {
  account: "settings-account",
  profile: "settings-profile",
  privacy: "settings-privacy",
  security: "settings-security",
  apps: "settings-apps",
  measurements: "settings-measurements",
  preferences: "settings-preferences",
};

export function isSettingsSectionKey(value: unknown): value is SettingsSectionKey {
  return SETTINGS_SECTION_KEYS.some((key) => key === value);
}
