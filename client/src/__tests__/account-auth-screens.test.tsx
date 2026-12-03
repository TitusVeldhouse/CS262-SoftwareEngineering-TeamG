import {
  renderRouter,
  screen,
  fireEvent,
  waitFor,
} from "expo-router/testing-library";
import { resetLocalAuthState } from "../data/auth-context";
import { createFakeAccountServer } from "../test-utils/fake-account-server";
import {
  buildPoiFilterFavorite,
  getFavoritesStorageAdapter,
  resetLocalFavoritesStorage,
} from "../data/favorites";

jest.mock("../components/FloorMapViewer", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  const { View: mockView } = jest.requireActual<typeof import("react-native")>(
    "react-native",
  );
  return function MockPlanViewer() {
    return mockReact.createElement(mockView, { testID: "plan-viewer" });
  };
});

describe("Account Auth Screens & User Avatar Integration", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    // Sign-up and login need a server; this fake one keeps accounts in memory.
    globalThis.fetch = createFakeAccountServer().fetch;
    resetLocalFavoritesStorage();
    resetLocalAuthState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("renders the guest avatar button in the top right corner and navigates to the login page", async () => {
    await renderRouter("src/app", { initialUrl: "/" });

    const avatarBtn = screen.getByTestId("user-avatar-button");
    expect(avatarBtn).toBeTruthy();
    expect(screen.getByText("Log In")).toBeTruthy();

    await fireEvent.press(avatarBtn);

    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });
    expect(screen.getByTestId("login-email-input")).toBeTruthy();
    expect(screen.getByTestId("login-password-input")).toBeTruthy();
    expect(screen.getByText("Haven't made an account yet? Click")).toBeTruthy();
    expect(screen.getByText("HERE!")).toBeTruthy();
  });

  it("navigates between Login and Sign Up via 'Click HERE!' links", async () => {
    await renderRouter("src/app", { initialUrl: "/login" });

    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });

    // Tap HERE! to go to signup page
    await fireEvent.press(screen.getByTestId("login-signup-link"));
    await waitFor(() => {
      expect(screen.getByTestId("signup-screen")).toBeTruthy();
    });
    expect(screen.getByTestId("signup-display-name-input")).toBeTruthy();
    expect(screen.getByText("Already have an account? Click")).toBeTruthy();

    // Tap HERE! to return to login page
    await fireEvent.press(screen.getByTestId("signup-login-link"));
    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });
  });

  it("shows Guest in the header after Continue as Guest, until the person signs in", async () => {
    await renderRouter("src/app", { initialUrl: "/" });
    expect(screen.getByTestId("user-avatar-guest-label")).toHaveTextContent("Log In");

    await fireEvent.press(screen.getByTestId("user-avatar-button"));
    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId("login-continue-guest-button"));

    await waitFor(() => {
      expect(screen.getByTestId("user-avatar-guest-label")).toHaveTextContent("Guest");
    });

    // Tapping Guest still offers to log in; signing up replaces it with the user.
    await fireEvent.press(screen.getByTestId("user-avatar-button"));
    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });
    await fireEvent.press(screen.getByTestId("login-signup-link"));
    await waitFor(() => {
      expect(screen.getByTestId("signup-screen")).toBeTruthy();
    });
    await fireEvent.changeText(screen.getByTestId("signup-email-input"), "guest@calvin.edu");
    await fireEvent.changeText(screen.getByTestId("signup-password-input"), "Calvin-Maps-42");
    await fireEvent.press(screen.getByTestId("signup-submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("user-avatar-circle")).toBeTruthy();
    });
    expect(screen.queryByTestId("user-avatar-guest-label")).toBeNull();
  });

  it("shows and hides the password with the eye button", async () => {
    await renderRouter("src/app", { initialUrl: "/login" });
    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });

    const input = () => screen.getByTestId("login-password-input");
    const toggle = () => screen.getByTestId("login-password-input-visibility");
    expect(input().props.secureTextEntry).toBe(true);
    expect(toggle().props.accessibilityLabel).toBe("Show password");

    await fireEvent.press(toggle());
    expect(input().props.secureTextEntry).toBe(false);
    expect(toggle().props.accessibilityLabel).toBe("Hide password");

    await fireEvent.press(toggle());
    expect(input().props.secureTextEntry).toBe(true);
  });

  it("keeps Create Account disabled until the password meets every rule", async () => {
    await renderRouter("src/app", { initialUrl: "/signup" });
    await waitFor(() => {
      expect(screen.getByTestId("signup-screen")).toBeTruthy();
    });

    const submitDisabled = () =>
      screen.getByTestId("signup-submit-button").props.accessibilityState?.disabled;
    const ruleMet = (id: string) =>
      screen.getByTestId(`signup-password-checklist-${id}`).props.accessibilityState
        ?.checked;

    await fireEvent.changeText(screen.getByTestId("signup-email-input"), "titus@calvin.edu");
    // The checklist only shows while the password is being typed.
    expect(screen.queryByTestId("signup-password-checklist")).toBeNull();
    await fireEvent(screen.getByTestId("signup-password-input"), "focus");
    expect(screen.getByTestId("signup-password-checklist")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("signup-password-input"), "password");
    expect(submitDisabled()).toBe(true);
    expect(ruleMet("length")).toBe(true);
    expect(ruleMet("upper")).toBe(false);
    expect(ruleMet("number")).toBe(false);
    expect(ruleMet("symbol")).toBe(false);
    expect(screen.getByTestId("signup-password-checklist-strength")).toHaveTextContent(
      "Weak",
    );

    // Leaving the field folds the list into one line of what is missing.
    await fireEvent(screen.getByTestId("signup-password-input"), "blur");
    expect(screen.queryByTestId("signup-password-checklist")).toBeNull();
    expect(screen.getByTestId("signup-password-checklist-missing")).toHaveTextContent(
      "Still needed: an uppercase letter, a number, a symbol (like ! ? # @)",
    );
    await fireEvent(screen.getByTestId("signup-password-input"), "focus");

    // Meets the character rules but contains the email name.
    await fireEvent.changeText(screen.getByTestId("signup-password-input"), "Titus-2026");
    expect(ruleMet("notCommon")).toBe(false);
    expect(submitDisabled()).toBe(true);

    await fireEvent.changeText(screen.getByTestId("signup-password-input"), "Calvin-Maps-42");
    for (const id of ["length", "upper", "lower", "number", "symbol", "notCommon"]) {
      expect(ruleMet(id)).toBe(true);
    }
    expect(screen.getByTestId("signup-password-checklist-strength")).toHaveTextContent(
      "Strong",
    );
    expect(submitDisabled()).toBeFalsy();

    // A finished, strong password leaves nothing behind.
    await fireEvent(screen.getByTestId("signup-password-input"), "blur");
    expect(screen.queryByTestId("signup-password-checklist")).toBeNull();
    expect(screen.queryByTestId("signup-password-checklist-missing")).toBeNull();
  });

  it("catches temporary guest favorites upon signing up, updates the avatar to user initials, and allows signing out", async () => {
    // 1. Start as guest on landing page and bookmark a favorite
    await renderRouter("src/app", { initialUrl: "/" });

    await fireEvent.press(screen.getByTestId("favorites-menu-toggle"));
    await fireEvent.press(screen.getByTestId("quick-add-poi:Restrooms"));
    expect(screen.getByTestId("favorite-item-poi:Restrooms")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("favorites-collapse-button"));

    // 2. Open login page from top-right avatar button
    await fireEvent.press(screen.getByTestId("user-avatar-button"));
    await waitFor(() => {
      expect(screen.getByTestId("login-screen")).toBeTruthy();
    });

    // 3. Switch to signup page via HERE! link
    await fireEvent.press(screen.getByTestId("login-signup-link"));
    await waitFor(() => {
      expect(screen.getByTestId("signup-screen")).toBeTruthy();
    });

    await fireEvent.changeText(
      screen.getByTestId("signup-display-name-input"),
      "Titus Veldhouse",
    );
    await fireEvent.changeText(
      screen.getByTestId("signup-email-input"),
      "titus@calvin.edu",
    );
    await fireEvent.changeText(
      screen.getByTestId("signup-password-input"),
      "Calvin-Maps-42",
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("signup-submit-button").props.accessibilityState?.disabled,
      ).toBeFalsy();
    });

    await fireEvent.press(screen.getByTestId("signup-submit-button"));

    // 4. Returns to previous screen; avatar now displays user initials and name
    await waitFor(() => {
      expect(screen.getByTestId("user-avatar-circle")).toBeTruthy();
      expect(screen.getByText("TV")).toBeTruthy();
      expect(screen.getByText("Titus Veldhouse")).toBeTruthy();
    });

    // Favorites menu still holds the caught favorite, now synced to account
    await fireEvent.press(screen.getByTestId("favorites-menu-toggle"));
    expect(screen.getByTestId("favorite-item-poi:Restrooms")).toBeTruthy();
    expect(screen.getByText("Account Synced · Titus Veldhouse")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("favorites-collapse-button"));

    // 5. Tap avatar to open dedicated Account Profile screen
    await fireEvent.press(screen.getByTestId("user-avatar-button"));
    await waitFor(() => {
      expect(screen.getByTestId("account-screen")).toBeTruthy();
    });
    expect(screen.getByTestId("account-display-name")).toHaveTextContent(
      "Titus Veldhouse",
    );
    expect(screen.getByTestId("account-email")).toHaveTextContent(
      "titus@calvin.edu",
    );
    expect(screen.getByTestId("account-sync-badge")).toHaveTextContent(
      "● Account Synced",
    );

    // 6. Sign out -> returns to guest mode with guest button and cleared temporary list
    await fireEvent.press(screen.getByTestId("account-sign-out-button"));

    await waitFor(() => {
      expect(screen.getByTestId("user-avatar-button")).toBeTruthy();
      expect(screen.getByText("Log In")).toBeTruthy();
    });

    expect(getFavoritesStorageAdapter().mode).toBe("local-temp");
    await fireEvent.press(screen.getByTestId("favorites-menu-toggle"));
    expect(screen.getByTestId("favorites-empty-state")).toBeTruthy();
    expect(screen.getByText("Temporary Local List")).toBeTruthy();
  });

  it("stores guest favorites strictly locally without server storage", () => {
    const storage = getFavoritesStorageAdapter();
    expect(storage.mode).toBe("local-temp");

    const sample = {
      ...buildPoiFilterFavorite("Printers"),
      createdAt: new Date().toISOString(),
    };
    storage.save([sample]);

    expect(storage.load()).toHaveLength(1);
    expect(storage.load()[0].id).toBe("poi:Printers");

    // Clearing expires/resets local session
    storage.clear();
    expect(storage.load()).toHaveLength(0);
  });
});

describe("Signing in without a server", () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  // Minimal web-style storage so the tests can see what the app saves.
  function installStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, String(value)),
      removeItem: (key: string) => void data.delete(key),
    } as unknown as Storage;
    (globalThis as { localStorage?: Storage }).localStorage = storage;
    return data;
  }

  beforeEach(() => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError("Network request failed"));
    resetLocalFavoritesStorage();
    resetLocalAuthState();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as { localStorage?: Storage }).localStorage = originalStorage;
  });

  it("shows a connection error instead of signing in offline", async () => {
    const storage = installStorage();
    await renderRouter("src/app", { initialUrl: "/login" });

    await fireEvent.changeText(screen.getByTestId("login-email-input"), "titus@calvin.edu");
    await fireEvent.changeText(screen.getByTestId("login-password-input"), "Calvin-Maps-42");
    await waitFor(() => {
      expect(
        screen.getByTestId("login-submit-button").props.accessibilityState?.disabled,
      ).toBeFalsy();
    });
    await fireEvent.press(screen.getByTestId("login-submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("login-error-text")).toHaveTextContent(/Can't reach server/);
    });
    expect(screen.getByTestId("login-screen")).toBeTruthy();
    // Nothing about the account, least of all the password, is stored.
    for (const value of storage.values()) expect(value).not.toContain("Calvin-Maps-42");
  });

  it("deletes passwords and sessions left by the old offline mode", async () => {
    const storage = installStorage({
      "calvinfinder.local.accountVault.v1": JSON.stringify({
        "titus@calvin.edu": { password: "Calvin-Maps-42" },
      }),
      "calvinfinder.auth.session.v1": JSON.stringify({
        user: { id: "local-user-titus@calvin.edu", email: "titus@calvin.edu" },
        profile: { id: "local-user-titus@calvin.edu", display_name: "Titus" },
        token: "local-token:titus@calvin.edu",
        source: "local-fallback",
      }),
    });

    await renderRouter("src/app", { initialUrl: "/" });

    expect(storage.has("calvinfinder.local.accountVault.v1")).toBe(false);
    expect(storage.has("calvinfinder.auth.session.v1")).toBe(false);
    expect(screen.getByText("Log In")).toBeTruthy();
  });
});
