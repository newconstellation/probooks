/** ProBooks colors: the blue of the ProBooks mark on calm surfaces. */
const light = {
  primary: "#0B5FD6",
  primaryDark: "#04207F",
  primarySoft: "#E8F0FE",
  primarySoftBorder: "#B7CCF5",
  onPrimary: "#FFFFFF",
  onPrimaryMuted: "#B9C7F5",
  background: "#F4F6FA",
  card: "#FFFFFF",
  text: "#0F172A",
  muted: "#64748B",
  faint: "#94A3B8",
  border: "#E2E8F0",
  neutralSoft: "#EEF2F7",
  segment: "#E9EDF3",
  shadow: "#0F172A",
  success: "#16A34A",
  successSoft: "#DCFCE7",
  warning: "#B45309",
  warningSoft: "#FEF3C7",
  danger: "#DC2626",
  dangerSoft: "#FEE2E2",
};

export type Palette = typeof light;

const dark: Palette = {
  primary: "#4C8DF6",
  primaryDark: "#0B2A6B",
  primarySoft: "#14233F",
  primarySoftBorder: "#2A4577",
  onPrimary: "#FFFFFF",
  onPrimaryMuted: "#B9C7F5",
  background: "#0B0F17",
  card: "#151B26",
  text: "#E8EDF5",
  muted: "#97A3B6",
  faint: "#6B778A",
  border: "#253042",
  neutralSoft: "#1E2735",
  segment: "#1E2735",
  shadow: "#000000",
  success: "#34C771",
  successSoft: "#0F2E1D",
  warning: "#F0A83A",
  warningSoft: "#33240C",
  danger: "#F26464",
  dangerSoft: "#3A1515",
};

export type ThemeSetting = "system" | "light" | "dark";
export type ColorScheme = "light" | "dark";

/**
 * The palette in use. Screens read it while rendering; switching themes
 * changes it in place and the app re-renders from the top.
 */
export const colors: Palette = { ...light };

export let colorScheme: ColorScheme = "light";

export function applyColorScheme(scheme: ColorScheme) {
  colorScheme = scheme;
  Object.assign(colors, scheme === "dark" ? dark : light);
}

export function resolveColorScheme(
  setting: ThemeSetting,
  system: string | null | undefined,
): ColorScheme {
  if (setting === "light" || setting === "dark") return setting;
  return system === "dark" ? "dark" : "light";
}

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
