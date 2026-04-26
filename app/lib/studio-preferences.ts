export type StudioThemeId =
  | "phosphor"
  | "amber"
  | "cyan"
  | "graphite"
  | "noir"
  | "contrast"
  | "blind-me"
  | "paper-dawn";

export type StudioFontId =
  | "geist"
  | "inter"
  | "ibm-plex"
  | "space-grotesk"
  | "outfit"
  | "work-sans"
  | "manrope"
  | "jetbrains"
  | "roboto-mono"
  | "system";

export const SS_GEN_STORAGE_KEYS = {
  savedStyles: "ssgen.savedCustomStyles.v1",
  timing: "ssgen.generationTiming.v1",
  imageProvider: "ssgen.imageProvider.v1",
  imageModel: "ssgen.imageModel.v1",
  defaultSaveLocation: "ssgen.defaultSaveLocation.v1",
  theme: "ssgen.theme",
  font: "ssgen.font",
  fontOverride: "ssgen.fontOverride",
  fontScale: "ssgen.fontScale",
  primaryFontColor: "ssgen.primaryFontColor",
  mutedFontColor: "ssgen.mutedFontColor",
  completionAlerts: "ssgen.completionAlerts",
  completionSound: "ssgen.completionSound",
  pipelineDocked: "ssgen.pipelineDocked",
  sandboxViewportPreset: "ssgen.sandboxViewportPreset",
  sandboxViewportWidth: "ssgen.sandboxViewportWidth",
  sandboxViewportHeight: "ssgen.sandboxViewportHeight",
  sandboxBackgroundMode: "ssgen.sandboxBackgroundMode",
  recentSourceImages: "ssgen.recentSourceImages.v1",
} as const;

export const STUDIO_THEME_OPTIONS: Array<{ id: StudioThemeId; label: string; defaultFont: StudioFontId }> = [
  { id: "phosphor", label: "Phosphor", defaultFont: "geist" },
  { id: "amber", label: "Amber CRT", defaultFont: "ibm-plex" },
  { id: "cyan", label: "Cyan Lab", defaultFont: "space-grotesk" },
  { id: "graphite", label: "Graphite", defaultFont: "inter" },
  { id: "noir", label: "Warm Noir", defaultFont: "manrope" },
  { id: "contrast", label: "High Contrast", defaultFont: "system" },
  { id: "blind-me", label: "Blind Me", defaultFont: "outfit" },
  { id: "paper-dawn", label: "Paper Dawn", defaultFont: "work-sans" },
];

export const STUDIO_FONT_OPTIONS: Array<{ id: StudioFontId; label: string }> = [
  { id: "geist", label: "Geist" },
  { id: "inter", label: "Inter" },
  { id: "ibm-plex", label: "IBM Plex Mono" },
  { id: "space-grotesk", label: "Space Grotesk" },
  { id: "outfit", label: "Outfit" },
  { id: "work-sans", label: "Work Sans" },
  { id: "manrope", label: "Manrope" },
  { id: "jetbrains", label: "JetBrains Mono" },
  { id: "roboto-mono", label: "Roboto Mono" },
  { id: "system", label: "System" },
];

export function isStudioThemeId(value: string | null): value is StudioThemeId {
  return STUDIO_THEME_OPTIONS.some((theme) => theme.id === value);
}

export function isStudioFontId(value: string | null): value is StudioFontId {
  return STUDIO_FONT_OPTIONS.some((font) => font.id === value);
}
