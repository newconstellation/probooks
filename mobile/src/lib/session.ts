import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { DEFAULT_SERVER_URL } from "./api";

/**
 * The sign-in to the ProBooks server. The token is kept in the iPhone
 * keychain; the password is never stored.
 */
export interface Session {
  serverUrl: string;
  email: string;
  token: string;
  /** The business the login opens by default; some calls need one. */
  organizationId?: string;
  signedInAt: string;
}

const KEY = "probooks.session";

// The keychain only exists on the phone; browser previews use local storage.
const store =
  Platform.OS === "web"
    ? {
        getItemAsync: async (k: string) =>
          globalThis.localStorage?.getItem(k) ?? null,
        setItemAsync: async (k: string, v: string) =>
          globalThis.localStorage?.setItem(k, v),
        deleteItemAsync: async (k: string) =>
          globalThis.localStorage?.removeItem(k),
      }
    : SecureStore;

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await store.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: Session) {
  await store.setItemAsync(KEY, JSON.stringify(session));
}

export async function clearSession() {
  await store.deleteItemAsync(KEY);
}

export function normalizeServerUrl(input: string): string {
  const trimmed = (input || "").trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_SERVER_URL;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Tokens last 30 days; warn a few days early. */
export function sessionDaysLeft(session: Session, now = Date.now()): number {
  const ageDays = (now - new Date(session.signedInAt).getTime()) / 86_400_000;
  return Math.max(0, Math.floor(30 - ageDays));
}
