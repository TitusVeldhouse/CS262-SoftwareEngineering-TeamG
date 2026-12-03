import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ApiConnectionError,
  ApiError,
  clearAccountFavorites,
  fetchAccountFavorites,
  fetchCurrentAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
  syncAccountFavorites,
  type AuthSessionResponse,
  type AuthUser,
  type UserProfile,
} from "../services/api";
import {
  createAccountFavoritesStorage,
  getFavoritesStorageAdapter,
  resetLocalFavoritesStorage,
  setFavoritesStorageAdapter,
  type FavoritePlace,
} from "./favorites";
import { useFavorites } from "./favorites-context";

const SESSION_STORAGE_KEY = "calvinfinder.auth.session.v1";
// Set when someone picks "Continue as Guest", so the header can say so.
const GUEST_MODE_STORAGE_KEY = "calvinfinder.guestMode.v1";
// Older builds kept an offline "account vault" here, with passwords in plain
// text. It is no longer written; any copy left on a device is deleted on load.
const LEGACY_LOCAL_VAULT_STORAGE_KEY = "calvinfinder.local.accountVault.v1";

export const SERVER_UNREACHABLE_MESSAGE =
  "Can't reach the CalvinFinder server. Check your connection and try again.";

// Accounts only exist on the server; there is no offline sign-in.
type AuthSource = "server";

type StoredSession = {
  user: AuthUser;
  profile: UserProfile;
  token: string;
  source: AuthSource;
};

export type AuthContextValue = {
  user: AuthUser | null;
  profile: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  authSource: AuthSource | null;
  /** True after "Continue as Guest", until the person signs in. */
  isGuest: boolean;
  continueAsGuest: () => void;
  clearError: () => void;
  login: (email: string, password: string) => Promise<boolean>;
  register: (
    email: string,
    password: string,
    displayName?: string,
  ) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshFavorites: () => Promise<void>;
};

const NOOP_AUTH: AuthContextValue = {
  user: null,
  profile: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  error: null,
  authSource: null,
  isGuest: false,
  continueAsGuest: () => {},
  clearError: () => {},
  login: async () => false,
  register: async () => false,
  logout: async () => {},
  refreshFavorites: async () => {},
};

const AuthContext = createContext<AuthContextValue>(NOOP_AUTH);

function getWebStorage(): Storage | null {
  try {
    const candidate = (globalThis as { localStorage?: Storage }).localStorage;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function"
    ) {
      return candidate;
    }
  } catch {
    // Ignore storage access errors.
  }
  return null;
}

function removeLegacyLocalVault(): void {
  const storage = getWebStorage();
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_LOCAL_VAULT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

function readPersistedSession(): StoredSession | null {
  removeLegacyLocalVault();
  const storage = getWebStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Omit<StoredSession, "source">> & {
      source?: string;
    };
    // Sessions from the removed offline mode were never known to the server.
    if (parsed.source && parsed.source !== "server") {
      storage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    if (parsed.user?.id && parsed.profile?.id && parsed.token) {
      return {
        user: parsed.user,
        profile: parsed.profile,
        token: parsed.token,
        source: "server",
      };
    }
  } catch {
    // Ignore malformed persisted session.
  }
  return null;
}

// Errors the server sent back (wrong password, email taken, ...) and
// connection errors (which name the server address) keep their own message;
// anything else gets a plain "can't reach the server".
function describeAuthError(err: unknown): string {
  if (err instanceof ApiError || err instanceof ApiConnectionError) {
    return err.message;
  }
  return SERVER_UNREACHABLE_MESSAGE;
}

function writePersistedSession(session: StoredSession | null): void {
  const storage = getWebStorage();
  if (!storage) return;
  try {
    if (!session) {
      storage.removeItem(SESSION_STORAGE_KEY);
    } else {
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage write errors.
  }
}

function readGuestMode(): boolean {
  try {
    return getWebStorage()?.getItem(GUEST_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeGuestMode(on: boolean): void {
  const storage = getWebStorage();
  if (!storage) return;
  try {
    if (on) storage.setItem(GUEST_MODE_STORAGE_KEY, "1");
    else storage.removeItem(GUEST_MODE_STORAGE_KEY);
  } catch {
    // Ignore storage write errors.
  }
}

/**
 * Clears the saved session, guest mode and any legacy offline account data
 * (intended for tests).
 */
export function resetLocalAuthState(): void {
  writePersistedSession(null);
  writeGuestMode(false);
  removeLegacyLocalVault();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { favorites, reloadFavorites } = useFavorites();
  const [session, setSession] = useState<StoredSession | null>(() =>
    readPersistedSession(),
  );
  const [isGuest, setIsGuest] = useState(() => readGuestMode());
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  const activateAccountStorage = useCallback(
    (
      nextSession: StoredSession,
      accountFavorites?: readonly FavoritePlace[],
    ) => {
      const { user, token } = nextSession;
      const adapter = createAccountFavoritesStorage({
        defaultAccountId: user.id,
        initialFavorites: accountFavorites,
        onSave: (nextFavorites) => {
          void syncAccountFavorites(token, nextFavorites).catch(() => {});
        },
        onClear: () => {
          void clearAccountFavorites(token).catch(() => {});
        },
      });

      setFavoritesStorageAdapter(adapter);
      reloadFavorites(user.id);
    },
    [reloadFavorites],
  );

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (!session) return;

    let cancelled = false;
    (async () => {
      try {
        const [me, favResponse] = await Promise.all([
          fetchCurrentAccount(session.token),
          fetchAccountFavorites(session.token),
        ]);
        if (cancelled) return;
        const refreshed: StoredSession = {
          user: me.user,
          profile: me.profile,
          token: session.token,
          source: "server",
        };
        setSession(refreshed);
        writePersistedSession(refreshed);
        activateAccountStorage(refreshed, favResponse.favorites);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          writePersistedSession(null);
          setSession(null);
          resetLocalFavoritesStorage();
          reloadFavorites(null);
        } else {
          // Preserve cached offline copy if backend is temporarily unreachable.
          activateAccountStorage(session);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session, activateAccountStorage, reloadFavorites]);

  const applyAuthenticatedSession = useCallback(
    (response: AuthSessionResponse) => {
      // Clear guest temp storage before switching to account mode so temporary items
      // don't reappear unexpectedly after signing out later.
      const prevAdapter = getFavoritesStorageAdapter();
      if (prevAdapter.mode === "local-temp") {
        prevAdapter.clear();
      }

      const nextSession: StoredSession = {
        user: response.user,
        profile: response.profile,
        token: response.token,
        source: "server",
      };
      setSession(nextSession);
      writePersistedSession(nextSession);
      setIsGuest(false);
      writeGuestMode(false);
      activateAccountStorage(nextSession, response.favorites);
    },
    [activateAccountStorage],
  );

  const login = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setIsLoading(true);
      setError(null);
      const guestFavorites =
        getFavoritesStorageAdapter().mode === "local-temp" ? [...favorites] : [];
      try {
        const response = await loginAccount({
          email,
          password,
          guestFavorites,
        });
        applyAuthenticatedSession(response);
        return true;
      } catch (err) {
        setError(describeAuthError(err));
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [favorites, applyAuthenticatedSession],
  );

  const register = useCallback(
    async (
      email: string,
      password: string,
      displayName?: string,
    ): Promise<boolean> => {
      setIsLoading(true);
      setError(null);
      const guestFavorites =
        getFavoritesStorageAdapter().mode === "local-temp" ? [...favorites] : [];
      try {
        const response = await registerAccount({
          email,
          password,
          displayName,
          guestFavorites,
        });
        applyAuthenticatedSession(response);
        return true;
      } catch (err) {
        setError(describeAuthError(err));
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [favorites, applyAuthenticatedSession],
  );

  const logout = useCallback(async (): Promise<void> => {
    const activeToken = session?.token;
    if (activeToken) {
      await logoutAccount(activeToken).catch(() => {});
    }
    writePersistedSession(null);
    setSession(null);
    setError(null);
    resetLocalFavoritesStorage();
    reloadFavorites(null);
  }, [session, reloadFavorites]);

  const refreshFavorites = useCallback(async (): Promise<void> => {
    if (!session) return;
    try {
      const res = await fetchAccountFavorites(session.token);
      activateAccountStorage(session, res.favorites);
    } catch {
      // Keep cached account list if server request fails.
    }
  }, [session, activateAccountStorage]);

  const continueAsGuest = useCallback(() => {
    setIsGuest(true);
    writeGuestMode(true);
    setError(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        profile: session?.profile ?? null,
        token: session?.token ?? null,
        isAuthenticated: Boolean(session?.user),
        isLoading,
        error,
        authSource: session?.source ?? null,
        isGuest: isGuest && !session,
        continueAsGuest,
        clearError,
        login,
        register,
        logout,
        refreshFavorites,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
