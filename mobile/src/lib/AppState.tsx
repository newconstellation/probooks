import type { ThemeSetting } from "../components/theme";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState as RNAppState } from "react-native";
import * as Network from "expo-network";
import { ApiError, OfflineError, ProBooksApi } from "./api";
import * as db from "./db";
import {
  clearSession,
  loadSession,
  saveSession,
  type Session,
} from "./session";
import { syncBusiness } from "./sync";
import { LOCAL_BUSINESS_ID, type Business, type TimerState } from "./types";

const LOCAL_BUSINESS: Business = {
  id: LOCAL_BUSINESS_ID,
  name: "On this phone",
  currency: "USD",
  syncedAt: null,
};

const AUTO_SYNC_MS = 5 * 60 * 1000;

interface AppContextValue {
  ready: boolean;
  session: Session | null;
  sessionExpired: boolean;
  businesses: Business[];
  business: Business;
  setBusinessId: (id: string) => Promise<void>;
  online: boolean;
  syncing: boolean;
  syncError: string | null;
  unsent: number;
  /** Bumps when local data changes, so screens reload. */
  version: number;
  refresh: () => void;
  /** Call after saving anything: refreshes screens and syncs when online. */
  changed: () => void;
  syncNow: () => Promise<void>;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  api: () => ProBooksApi | null;
  timer: TimerState | null;
  setTimer: (timer: TimerState | null) => Promise<void>;
  overtimeAfter: number;
  setOvertimeAfter: (hours: number) => Promise<void>;
  /** Hours in a day after which time is double time; 0 when off. */
  doubleTimeAfter: number;
  setDoubleTimeAfter: (hours: number) => Promise<void>;
  themeSetting: ThemeSetting;
  setThemeSetting: (setting: ThemeSetting) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp outside AppProvider");
  return value;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [businessId, setBusinessIdState] = useState<string>(LOCAL_BUSINESS_ID);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(0);
  const [version, setVersion] = useState(0);
  const [timer, setTimerState] = useState<TimerState | null>(null);
  const [overtimeAfter, setOvertimeAfterState] = useState(8);
  const [doubleTimeAfter, setDoubleTimeAfterState] = useState(0);
  const [themeSetting, setThemeSettingState] = useState<ThemeSetting>("system");
  const syncingRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const businessIdRef = useRef(businessId);
  sessionRef.current = session;
  businessIdRef.current = businessId;

  const business = useMemo(
    () => businesses.find((b) => b.id === businessId) || LOCAL_BUSINESS,
    [businesses, businessId],
  );

  const reloadBusinesses = useCallback(async () => {
    setBusinesses(await db.listBusinesses());
  }, []);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  // Start-up: open the database, read the saved sign-in and settings.
  useEffect(() => {
    (async () => {
      await db.getDb();
      const saved = await loadSession();
      setSession(saved);
      await reloadBusinesses();
      const lastBusiness = await db.getSetting("businessId");
      if (lastBusiness) setBusinessIdState(lastBusiness);
      setTimerState(await db.getJsonSetting<TimerState>("timer"));
      const ot = Number(await db.getSetting("overtimeAfter"));
      if (ot > 0) setOvertimeAfterState(ot);
      const dt = Number(await db.getSetting("doubleTimeAfter"));
      if (dt > 0) setDoubleTimeAfterState(dt);
      const theme = await db.getSetting("theme");
      if (theme === "light" || theme === "dark") setThemeSettingState(theme);
      const state = await Network.getNetworkStateAsync().catch(() => null);
      if (state)
        setOnline(
          state.isInternetReachable !== false && state.isConnected !== false,
        );
      setReady(true);
    })();
  }, [reloadBusinesses]);

  useEffect(() => {
    if (!ready) return;
    db.countUnsent(businessId).then(setUnsent);
  }, [ready, businessId, version]);

  const api = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return null;
    return new ProBooksApi(s.serverUrl, s.token, s.organizationId);
  }, []);

  const syncNow = useCallback(async () => {
    const s = sessionRef.current;
    const id = businessIdRef.current;
    if (!s || syncingRef.current || id === LOCAL_BUSINESS_ID) return;
    // Claim the sync before any await, so two triggers never run at once.
    syncingRef.current = true;
    setSyncing(true);
    try {
      const target = await db.getBusiness(id);
      if (!target) return;
      const client = new ProBooksApi(s.serverUrl, s.token, id);
      const result = await syncBusiness(client, target);
      setSyncError(
        result.problems > 0
          ? `${result.problems} item${result.problems === 1 ? "" : "s"} need a look.`
          : null,
      );
      setSessionExpired(false);
      setOnline(true);
    } catch (err) {
      if (err instanceof OfflineError) {
        setOnline(false);
        setSyncError(null);
      } else if (err instanceof ApiError && err.status === 401) {
        setSessionExpired(true);
        setSyncError(
          "Your sign-in expired. Sign in again to send your changes.",
        );
      } else {
        setSyncError(err instanceof Error ? err.message : "Sync failed.");
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      await reloadBusinesses();
      refresh();
    }
  }, [refresh, reloadBusinesses]);

  const changed = useCallback(() => {
    refresh();
    syncNow();
  }, [refresh, syncNow]);

  // Sync when the connection comes back, when the app opens, and every few minutes.
  useEffect(() => {
    if (!ready) return;
    const netSub = Network.addNetworkStateListener((state) => {
      const isOnline =
        state.isInternetReachable !== false && state.isConnected !== false;
      setOnline(isOnline);
      if (isOnline) syncNow();
    });
    const appSub = RNAppState.addEventListener("change", (state) => {
      if (state === "active") syncNow();
    });
    const interval = setInterval(() => {
      if (RNAppState.currentState === "active") syncNow();
    }, AUTO_SYNC_MS);
    syncNow();
    return () => {
      netSub.remove();
      appSub.remove();
      clearInterval(interval);
    };
  }, [ready, syncNow, session, businessId]);

  const setBusinessId = useCallback(async (id: string) => {
    setBusinessIdState(id);
    businessIdRef.current = id;
    await db.setSetting("businessId", id);
    setVersion((v) => v + 1);
  }, []);

  const signIn = useCallback(
    async (next: Session) => {
      await saveSession(next);
      setSession(next);
      sessionRef.current = next;
      setSessionExpired(false);
      setSyncError(null);
      // Load the businesses this login can use.
      const client = new ProBooksApi(
        next.serverUrl,
        next.token,
        next.organizationId,
      );
      const workspaces = (await client.workspaces()).filter(
        (w) => w.isReady !== false,
      );
      for (const w of workspaces) {
        const existing = await db.getBusiness(w.organizationId);
        await db.saveBusiness({
          id: w.organizationId,
          name: w.metadata?.name || w.name || "Business",
          currency: w.metadata?.baseCurrency || w.baseCurrency || "USD",
          syncedAt: existing?.syncedAt ?? null,
        });
      }
      await reloadBusinesses();
      const current = businessIdRef.current;
      const known = workspaces.some((w) => w.organizationId === current);
      if (!known && workspaces[0]) {
        await setBusinessId(workspaces[0].organizationId);
      }
      syncNow();
    },
    [reloadBusinesses, setBusinessId, syncNow],
  );

  const signOut = useCallback(async () => {
    await clearSession();
    setSession(null);
    sessionRef.current = null;
    setSessionExpired(false);
    setSyncError(null);
  }, []);

  const setTimer = useCallback(async (next: TimerState | null) => {
    setTimerState(next);
    await db.setJsonSetting("timer", next);
  }, []);

  const setOvertimeAfter = useCallback(async (hours: number) => {
    setOvertimeAfterState(hours);
    await db.setSetting("overtimeAfter", String(hours));
  }, []);

  const setDoubleTimeAfter = useCallback(async (hours: number) => {
    setDoubleTimeAfterState(hours);
    await db.setSetting("doubleTimeAfter", String(hours));
  }, []);

  const setThemeSetting = useCallback(async (setting: ThemeSetting) => {
    setThemeSettingState(setting);
    await db.setSetting("theme", setting);
  }, []);

  const value: AppContextValue = {
    ready,
    session,
    sessionExpired,
    businesses,
    business,
    setBusinessId,
    online,
    syncing,
    syncError,
    unsent,
    version,
    refresh,
    changed,
    syncNow,
    signIn,
    signOut,
    api,
    timer,
    setTimer,
    overtimeAfter,
    setOvertimeAfter,
    doubleTimeAfter,
    setDoubleTimeAfter,
    themeSetting,
    setThemeSetting,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Loads data for a screen and reloads it whenever local data changes. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const { version, ready } = useApp();
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    loader().then((value) => {
      if (alive) setData(value);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, version, ...deps]);
  return data;
}
