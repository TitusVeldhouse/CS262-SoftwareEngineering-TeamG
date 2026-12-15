import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useFavorites } from "../data/favorites-context";
import { useAuth } from "../data/auth-context";
import { PasswordInput } from "./PasswordInput";
import { checkPassword } from "../data/password-strength";
import { PasswordChecklist } from "./PasswordChecklist";
import {
  buildBuildingFavorite,
  buildPoiFilterFavorite,
  buildRoomFavorite,
  type FavoritePlace,
  type FavoritePlaceKind,
  type NewFavoritePlace,
} from "../data/favorites";
import {
  CAMPUS_TO_MANIFEST_BUILDINGS,
  LOCATIONS,
  POINTS_OF_INTEREST,
} from "../data/campus-places";
import { getAllRooms } from "../data/campus-layout";
import { CALVIN_COLORS } from "../theme/colors";

const ACCENT = CALVIN_COLORS.maroon;
const INK = CALVIN_COLORS.ink;
const SUBTLE = CALVIN_COLORS.subtle;
const BORDER = CALVIN_COLORS.border;
const GOLD = CALVIN_COLORS.goldDark;
const GOLD_BG = CALVIN_COLORS.goldLight;

type DrawerFilter = "all" | "room" | "poi" | "building";

const KIND_LABELS: Record<FavoritePlaceKind, string> = {
  room: "ROOM",
  floor: "FLOOR",
  poi: "POI",
  building: "BUILDING",
};

const KIND_BADGE_COLORS: Record<
  FavoritePlaceKind,
  { bg: string; text: string }
> = {
  room: { bg: CALVIN_COLORS.maroonLight, text: CALVIN_COLORS.maroon },
  floor: { bg: CALVIN_COLORS.goldLight, text: CALVIN_COLORS.goldDark },
  // Keep POIs distinguishable while using a quieter supporting color.
  poi: { bg: "#EAF3ED", text: "#35664A" },
  building: { bg: CALVIN_COLORS.maroonDark, text: "#FFFFFF" },
};

const FILTER_OPTIONS: readonly { key: DrawerFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "room", label: "Rooms" },
  { key: "poi", label: "POIs" },
  { key: "building", label: "Buildings" },
];

type QuickCandidate = {
  place: NewFavoritePlace;
  searchText: string;
};

function matchesFilter(item: FavoritePlace, filter: DrawerFilter): boolean {
  if (filter === "all") return true;
  if (filter === "building") {
    return item.kind === "building" || item.kind === "floor";
  }
  return item.kind === filter;
}

export function FavoritesToggleButton({
  testID = "favorites-menu-toggle",
  compact = false,
}: {
  testID?: string;
  /** Icon only, for narrow phone headers. */
  compact?: boolean;
}) {
  const { favorites, isDrawerOpen, toggleDrawer } = useFavorites();
  const count = favorites.length;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ expanded: isDrawerOpen }}
      accessibilityLabel={
        count > 0 ? `Favorites menu, ${count} saved` : "Open favorites menu"
      }
      style={({ pressed }) => [
        styles.toggleButton,
        isDrawerOpen && styles.toggleButtonActive,
        pressed && styles.toggleButtonPressed,
      ]}
      onPress={toggleDrawer}
    >
      <Text
        style={[
          styles.toggleStar,
          count > 0 && styles.toggleStarSaved,
          isDrawerOpen && styles.toggleTextActive,
        ]}
      >
        {count > 0 ? "★" : "☆"}
      </Text>
      {!compact && (
        <Text
          style={[
            styles.toggleLabel,
            isDrawerOpen && styles.toggleTextActive,
          ]}
        >
          Favorites
        </Text>
      )}
      {count > 0 && (
        <View
          style={[
            styles.toggleBadge,
            isDrawerOpen && styles.toggleBadgeActive,
          ]}
          testID="favorites-count-badge"
        >
          <Text
            style={[
              styles.toggleBadgeText,
              isDrawerOpen && styles.toggleBadgeTextActive,
            ]}
          >
            {count}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export default function FavoritesDrawer() {
  const router = useRouter();
  const {
    favorites,
    storageMode,
    isDrawerOpen,
    closeDrawer,
    isFavorite,
    removeFavorite,
    toggleFavorite,
    clearFavorites,
  } = useFavorites();

  const {
    user,
    profile,
    isAuthenticated,
    isLoading: isAuthLoading,
    error: authError,
    clearError: clearAuthError,
    login,
    register,
    logout,
  } = useAuth();

  const [filter, setFilter] = useState<DrawerFilter>("all");
  const [quickQuery, setQuickQuery] = useState("");
  const [slideAnim] = useState(() => new Animated.Value(0));
  const [showAuthForm, setShowAuthForm] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [displayNameInput, setDisplayNameInput] = useState("");
  const isRegistering = authMode === "register";
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const passwordCheck = checkPassword(passwordInput, emailInput);
  // New accounts must meet the strength rules; signing in only needs a password.
  const canSubmitAuth =
    !isAuthLoading &&
    Boolean(emailInput.trim()) &&
    (isRegistering ? passwordCheck.ok : passwordInput.length > 0);

  const handleAuthSubmit = async () => {
    const trimmedEmail = emailInput.trim();
    const ok =
      authMode === "login"
        ? await login(trimmedEmail, passwordInput)
        : await register(trimmedEmail, passwordInput, displayNameInput.trim());
    if (ok) {
      setPasswordInput("");
      setAuthMode("login");
      setShowAuthForm(false);
    }
  };

  useEffect(() => {
    if (isDrawerOpen) {
      slideAnim.setValue(40);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: false,
      }).start();
    }
  }, [isDrawerOpen, slideAnim]);

  const allQuickCandidates = useMemo<QuickCandidate[]>(() => {
    const manifestToCampus = new Map<string, string>();
    for (const [campusName, manifestName] of Object.entries(
      CAMPUS_TO_MANIFEST_BUILDINGS,
    )) {
      manifestToCampus.set(manifestName, campusName);
    }

    const candidates: QuickCandidate[] = [];

    for (const poi of POINTS_OF_INTEREST) {
      const place = buildPoiFilterFavorite(poi);
      candidates.push({
        place,
        searchText: `${poi} poi campus filter`.toLowerCase(),
      });
    }

    for (const room of getAllRooms()) {
      const campusName = manifestToCampus.get(room.building);
      const place = buildRoomFavorite(room, room.building, room.floor, campusName);
      const aliasText = room.aliases ? room.aliases.join(" ") : "";
      candidates.push({
        place,
        searchText: `${room.id} ${room.roomNumber} ${room.name ?? ""} ${room.building} ${room.floor} ${aliasText}`.toLowerCase(),
      });
    }

    for (const loc of LOCATIONS) {
      const place = buildBuildingFavorite(
        loc.name,
        CAMPUS_TO_MANIFEST_BUILDINGS[loc.name],
      );
      candidates.push({
        place,
        searchText: `${loc.name} building campus`.toLowerCase(),
      });
    }

    return candidates;
  }, []);

  const quickSuggestions = useMemo(() => {
    const trimmed = quickQuery.trim().toLowerCase();
    if (!trimmed) {
      const starterIds = new Set([
        "poi:Restrooms",
        "room:HH-211",
        "room:HEK-CAFE",
        "building:Hiemenga Hall",
      ]);
      const unsavedStarters = allQuickCandidates.filter(
        (c) => starterIds.has(c.place.id) && !isFavorite(c.place.id),
      );
      if (unsavedStarters.length > 0) {
        return unsavedStarters;
      }
      return allQuickCandidates
        .filter((c) => !isFavorite(c.place.id))
        .slice(0, 4);
    }
    return allQuickCandidates
      .filter((candidate) => candidate.searchText.includes(trimmed))
      .slice(0, 6);
  }, [allQuickCandidates, quickQuery, isFavorite]);

  const filteredFavorites = useMemo(
    () => favorites.filter((item) => matchesFilter(item, filter)),
    [favorites, filter],
  );

  const navigateToFavorite = (item: FavoritePlace) => {
    closeDrawer();
    if (item.poiFilter) {
      router.push({
        pathname: "/finder",
        params: { poi: item.poiFilter },
      });
      return;
    }

    if (item.building && (item.roomId || item.floor)) {
      router.push({
        pathname: "/room-search",
        params: {
          building: item.building,
          ...(item.floor ? { floor: item.floor } : {}),
          ...(item.roomId ? { roomId: item.roomId } : {}),
        },
      });
      return;
    }

    if (item.campusLocation || item.building) {
      router.push({
        pathname: "/finder",
        params: {
          building: item.campusLocation ?? item.building,
        },
      });
    }
  };

  if (!isDrawerOpen) {
    return null;
  }

  return (
    <View style={styles.overlay} testID="favorites-drawer-overlay">
      <Pressable
        testID="favorites-backdrop"
        accessibilityRole="button"
        accessibilityLabel="Close favorites menu"
        style={styles.backdrop}
        onPress={closeDrawer}
      />

      <Animated.View
        testID="favorites-drawer"
        style={[
          styles.drawerPanel,
          { transform: [{ translateX: slideAnim }] },
        ]}
      >
        {/* Side rail collapse handle on the inner left edge of the panel */}
        <Pressable
          testID="favorites-side-collapse-handle"
          accessibilityRole="button"
          accessibilityLabel="Collapse side favorites menu"
          style={styles.sideRailHandle}
          onPress={closeDrawer}
        >
          <Text style={styles.sideRailHandleText}>›</Text>
        </Pressable>

        <View style={styles.drawerHeader}>
          <View style={styles.drawerTitleRow}>
            <Text style={styles.drawerStar}>★</Text>
            <Text style={styles.drawerTitle}>Favorites</Text>
            <View style={styles.headerCountPill}>
              <Text style={styles.headerCountText}>{favorites.length}</Text>
            </View>
          </View>
          <View style={styles.headerRightActions}>
            <Pressable
              testID="drawer-avatar-button"
              accessibilityRole="button"
              accessibilityLabel={
                isAuthenticated ? "Open account profile" : "Log in to account"
              }
              style={({ pressed }) => [
                styles.drawerAvatarButton,
                pressed && styles.drawerAvatarButtonPressed,
              ]}
              onPress={() => {
                closeDrawer();
                if (isAuthenticated) {
                  router.push("/account");
                } else {
                  router.push("/login");
                }
              }}
            >
              {isAuthenticated ? (
                <View style={styles.drawerAvatarCircle}>
                  <Text style={styles.drawerAvatarInitials}>
                    {((profile?.display_name || user?.email || "U")[0]).toUpperCase()}
                  </Text>
                </View>
              ) : (
                <View style={styles.drawerGuestCircle}>
                  <Text style={styles.drawerGuestIcon}>👤</Text>
                </View>
              )}
            </Pressable>
            <Pressable
              testID="favorites-collapse-button"
              accessibilityRole="button"
              accessibilityLabel="Collapse favorites menu"
              style={({ pressed }) => [
                styles.collapseButton,
                pressed && styles.collapseButtonPressed,
              ]}
              onPress={closeDrawer}
            >
              <Text style={styles.collapseButtonText}>Collapse ›</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.storageNotice} testID="favorites-storage-notice">
          <View style={styles.storageNoticeTopRow}>
            <View style={styles.storageNoticeTextCol}>
              <Text style={styles.storageNoticeTitle}>
                {isAuthenticated
                  ? `Account Synced · ${profile?.display_name || user?.email}`
                  : storageMode === "account"
                    ? "Account Synced"
                    : "Temporary Local List"}
              </Text>
              <Text style={styles.storageNoticeBody}>
                {isAuthenticated
                  ? `Signed in as ${user?.email}. Favorites are stored and returned for your account.`
                  : storageMode === "account"
                    ? "Synced to your logged-in account."
                    : "Saved locally on this device. Sign in to catch & save your favorites to your account."}
              </Text>
            </View>
            {isAuthenticated ? (
              <View style={styles.accountActionRow}>
                <Pressable
                  testID="account-profile-button"
                  accessibilityRole="button"
                  accessibilityLabel="View profile"
                  style={({ pressed }) => [
                    styles.accountSmallButton,
                    pressed && styles.accountSmallButtonPressed,
                  ]}
                  onPress={() => {
                    closeDrawer();
                    router.push("/account");
                  }}
                >
                  <Text style={styles.accountSmallButtonText}>Profile</Text>
                </Pressable>
                <Pressable
                  testID="account-logout-button"
                  accessibilityRole="button"
                  accessibilityLabel="Sign out of account"
                  style={({ pressed }) => [
                    styles.accountSmallButton,
                    pressed && styles.accountSmallButtonPressed,
                  ]}
                  onPress={() => {
                    setAuthMode("login");
                    void logout();
                  }}
                >
                  <Text style={styles.accountSmallButtonText}>Sign Out</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.accountActionRow}>
                <Pressable
                  testID="drawer-login-page-button"
                  accessibilityRole="button"
                  accessibilityLabel="Go to login page"
                  style={({ pressed }) => [
                    styles.accountSmallButton,
                    pressed && styles.accountSmallButtonPressed,
                  ]}
                  onPress={() => {
                    closeDrawer();
                    router.push("/login");
                  }}
                >
                  <Text style={styles.accountSmallButtonText}>Login Page ›</Text>
                </Pressable>
                <Pressable
                  testID="favorites-account-toggle"
                  accessibilityRole="button"
                  accessibilityLabel={
                    showAuthForm ? "Hide account form" : "Open account sign in"
                  }
                  style={({ pressed }) => [
                    styles.accountPrimarySmallButton,
                    pressed && styles.accountPrimarySmallButtonPressed,
                  ]}
                  onPress={() => {
                    clearAuthError();
                    setShowAuthForm((prev) => !prev);
                  }}
                >
                  <Text style={styles.accountPrimarySmallButtonText}>
                    {showAuthForm ? "Close" : "Sign In"}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          {!isAuthenticated && showAuthForm && (
            <View style={styles.authForm} testID="favorites-account-form">
              <View style={styles.authModeRow}>
                <Pressable
                  testID="account-mode-login"
                  accessibilityRole="button"
                  style={[
                    styles.authModeChip,
                    authMode === "login" && styles.authModeChipActive,
                  ]}
                  onPress={() => {
                    clearAuthError();
                    setAuthMode("login");
                  }}
                >
                  <Text
                    style={[
                      styles.authModeChipText,
                      authMode === "login" && styles.authModeChipTextActive,
                    ]}
                  >
                    Sign In
                  </Text>
                </Pressable>
                <Pressable
                  testID="account-mode-register"
                  accessibilityRole="button"
                  style={[
                    styles.authModeChip,
                    authMode === "register" && styles.authModeChipActive,
                  ]}
                  onPress={() => {
                    clearAuthError();
                    setAuthMode("register");
                  }}
                >
                  <Text
                    style={[
                      styles.authModeChipText,
                      authMode === "register" && styles.authModeChipTextActive,
                    ]}
                  >
                    Create Account
                  </Text>
                </Pressable>
              </View>

              {authMode === "register" && (
                <TextInput
                  testID="account-display-name-input"
                  accessibilityLabel="Display name"
                  style={styles.authInput}
                  value={displayNameInput}
                  onChangeText={setDisplayNameInput}
                  placeholder="Display name"
                  placeholderTextColor={SUBTLE}
                />
              )}

              <TextInput
                testID="account-email-input"
                accessibilityLabel="Account email"
                style={styles.authInput}
                value={emailInput}
                onChangeText={setEmailInput}
                placeholder="Email address"
                placeholderTextColor={SUBTLE}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
              />

              <PasswordInput
                testID="account-password-input"
                accessibilityLabel="Account password"
                style={styles.authInput}
                value={passwordInput}
                onChangeText={setPasswordInput}
                placeholder={isRegistering ? "Create a strong password" : "Password"}
                placeholderTextColor={SUBTLE}
                autoComplete={isRegistering ? "new-password" : "current-password"}
                textContentType={isRegistering ? "newPassword" : "password"}
                maxLength={128}
                onFocus={() => setIsPasswordFocused(true)}
                onBlur={() => setIsPasswordFocused(false)}
              />

              {isRegistering && (
                <PasswordChecklist
                  check={passwordCheck}
                  active={isPasswordFocused}
                  testID="account-password-checklist"
                />
              )}

              {authError && (
                <Text style={styles.authErrorText} testID="account-auth-error">
                  {authError}
                </Text>
              )}

              <Pressable
                testID="account-submit-button"
                accessibilityRole="button"
                disabled={!canSubmitAuth}
                style={({ pressed }) => [
                  styles.authSubmitButton,
                  pressed && styles.authSubmitButtonPressed,
                  !canSubmitAuth && styles.authSubmitButtonDisabled,
                ]}
                onPress={() => {
                  void handleAuthSubmit();
                }}
              >
                <Text style={styles.authSubmitButtonText}>
                  {isAuthLoading
                    ? "Working..."
                    : authMode === "login"
                      ? "Sign In & Sync Favorites"
                      : "Create Account & Save Favorites"}
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {favorites.length > 0 && (
          <View style={styles.filterRow}>
            {FILTER_OPTIONS.map((option) => {
              const active = filter === option.key;
              return (
                <Pressable
                  key={option.key}
                  testID={`favorites-filter-${option.key}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.filterChip,
                    active && styles.filterChipActive,
                  ]}
                  onPress={() => setFilter(option.key)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <ScrollView
          style={styles.scrollBody}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {favorites.length === 0 ? (
            <View style={styles.emptyState} testID="favorites-empty-state">
              <Text style={styles.emptyIcon}>☆</Text>
              <Text style={styles.emptyTitle}>No saved favorites yet</Text>
              <Text style={styles.emptyBody}>
                Tap ☆ on any building, floor, room, or POI on the map to bookmark
                it here for quick navigation.
              </Text>
            </View>
          ) : filteredFavorites.length === 0 ? (
            <Text style={styles.filteredEmpty}>
              No saved items match this filter.
            </Text>
          ) : (
            <View style={styles.listSection}>
              {filteredFavorites.map((item) => {
                const badgeStyle = KIND_BADGE_COLORS[item.kind];
                return (
                  <View
                    key={item.id}
                    testID={`favorite-item-${item.id}`}
                    style={styles.favoriteCard}
                  >
                    <Pressable
                      testID={`favorite-navigate-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Navigate to ${item.title}`}
                      style={({ pressed }) => [
                        styles.favoriteMain,
                        pressed && styles.favoriteMainPressed,
                      ]}
                      onPress={() => navigateToFavorite(item)}
                    >
                      <View
                        style={[
                          styles.kindBadge,
                          { backgroundColor: badgeStyle.bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.kindBadgeText,
                            { color: badgeStyle.text },
                          ]}
                        >
                          {KIND_LABELS[item.kind]}
                        </Text>
                      </View>
                      <Text style={styles.favoriteTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.subtitle && (
                        <Text style={styles.favoriteSubtitle} numberOfLines={1}>
                          {item.subtitle}
                        </Text>
                      )}
                    </Pressable>

                    <Pressable
                      testID={`favorite-remove-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.title} from favorites`}
                      style={({ pressed }) => [
                        styles.removeButton,
                        pressed && styles.removeButtonPressed,
                      ]}
                      onPress={() => removeFavorite(item.id)}
                    >
                      <Text style={styles.removeButtonText}>✕</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}

          {/* Quick-add search so POIs and Rooms can also be saved right from the drawer */}
          <View style={styles.quickAddSection}>
            <Text style={styles.quickAddHeading}>Quick Add Place</Text>
            <TextInput
              testID="favorites-quick-add-input"
              accessibilityLabel="Quick add a room or POI"
              style={styles.quickAddInput}
              value={quickQuery}
              onChangeText={setQuickQuery}
              placeholder="Search rooms, POIs, buildings..."
              placeholderTextColor={SUBTLE}
              autoCorrect={false}
            />
            {quickSuggestions.length === 0 ? (
              <Text style={styles.quickEmpty}>No matching places found.</Text>
            ) : (
              quickSuggestions.map(({ place }) => {
                const saved = isFavorite(place.id);
                return (
                  <Pressable
                    key={place.id}
                    testID={`quick-add-${place.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: saved }}
                    style={({ pressed }) => [
                      styles.quickRow,
                      pressed && styles.quickRowPressed,
                    ]}
                    onPress={() => toggleFavorite(place)}
                  >
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.quickTitle} numberOfLines={1}>
                        {place.title}
                      </Text>
                      {place.subtitle && (
                        <Text style={styles.quickSubtitle} numberOfLines={1}>
                          {place.subtitle}
                        </Text>
                      )}
                    </View>
                    <View
                      style={[
                        styles.quickActionPill,
                        saved && styles.quickActionPillSaved,
                      ]}
                    >
                      <Text
                        style={[
                          styles.quickActionText,
                          saved && styles.quickActionTextSaved,
                        ]}
                      >
                        {saved ? "★ Saved" : "+ Save"}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>
        </ScrollView>

        {favorites.length > 0 && (
          <View style={styles.drawerFooter}>
            <Pressable
              testID="favorites-clear-button"
              accessibilityRole="button"
              accessibilityLabel="Clear all favorites"
              style={({ pressed }) => [
                styles.clearButton,
                pressed && styles.clearButtonPressed,
              ]}
              onPress={clearFavorites}
            >
              <Text style={styles.clearButtonText}>
                {isAuthenticated || storageMode === "account"
                  ? "Clear Account Favorites"
                  : "Clear Temporary List"}
              </Text>
            </Pressable>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggleButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CALVIN_COLORS.surface,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 12,
    gap: 5,
  },
  toggleButtonActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  toggleButtonPressed: {
    opacity: 0.85,
  },
  toggleStar: {
    fontSize: 14,
    color: SUBTLE,
  },
  toggleStarSaved: {
    color: GOLD,
  },
  toggleLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12.5,
    color: INK,
  },
  toggleTextActive: {
    color: "#FFFFFF",
  },
  toggleBadge: {
    backgroundColor: GOLD_BG,
    borderRadius: 999,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  toggleBadgeActive: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  toggleBadgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: GOLD,
  },
  toggleBadgeTextActive: {
    color: "#FFFFFF",
  },

  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  backdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(36, 24, 27, 0.48)",
  },
  drawerPanel: {
    width: 328,
    maxWidth: "88%",
    height: "100%",
    backgroundColor: CALVIN_COLORS.surface,
    borderLeftWidth: 1,
    borderLeftColor: BORDER,
    shadowColor: CALVIN_COLORS.ink,
    shadowOpacity: 0.24,
    shadowRadius: 20,
    shadowOffset: { width: -5, height: 0 },
    elevation: 16,
    paddingTop: 52,
    position: "relative",
  },
  sideRailHandle: {
    position: "absolute",
    left: -24,
    top: "45%",
    width: 24,
    height: 54,
    backgroundColor: ACCENT,
    borderTopLeftRadius: 10,
    borderBottomLeftRadius: 10,
    borderWidth: 1,
    borderRightWidth: 0,
    borderColor: ACCENT,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: CALVIN_COLORS.ink,
    shadowOpacity: 0.18,
    shadowRadius: 7,
    shadowOffset: { width: -2, height: 0 },
    elevation: 8,
  },
  sideRailHandleText: {
    fontSize: 18,
    color: CALVIN_COLORS.white,
    fontFamily: "Inter_700Bold",
  },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: ACCENT,
    borderBottomWidth: 1,
    borderBottomColor: CALVIN_COLORS.maroonDark,
  },
  drawerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  drawerAvatarButton: {
    padding: 2,
    borderRadius: 999,
  },
  drawerAvatarButtonPressed: {
    opacity: 0.75,
  },
  drawerAvatarCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: CALVIN_COLORS.gold,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  drawerAvatarInitials: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    color: CALVIN_COLORS.maroonDark,
  },
  drawerGuestCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerGuestIcon: {
    fontSize: 12,
  },
  drawerStar: {
    fontSize: 19,
    color: CALVIN_COLORS.gold,
  },
  drawerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    color: CALVIN_COLORS.white,
    letterSpacing: 0.2,
  },
  headerCountPill: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  headerCountText: {
    fontFamily: "Inter_700Bold",
    fontSize: 11.5,
    color: CALVIN_COLORS.white,
  },
  collapseButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: CALVIN_COLORS.white,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.goldLight,
  },
  collapseButtonPressed: {
    backgroundColor: CALVIN_COLORS.goldLight,
  },
  collapseButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: ACCENT,
  },
  storageNotice: {
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 13,
    paddingVertical: 12,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: "#EEDC83",
    borderRadius: 13,
  },
  storageNoticeTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  accountActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  storageNoticeTextCol: {
    flex: 1,
  },
  storageNoticeTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11.5,
    color: INK,
  },
  storageNoticeBody: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    lineHeight: 15,
    color: SUBTLE,
    marginTop: 2,
  },
  accountPrimarySmallButton: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: ACCENT,
  },
  accountPrimarySmallButtonPressed: {
    opacity: 0.85,
  },
  accountPrimarySmallButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  accountSmallButton: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: BORDER,
  },
  accountSmallButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderColor: CALVIN_COLORS.maroon,
  },
  accountSmallButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: INK,
  },
  authForm: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    gap: 7,
  },
  authModeRow: {
    flexDirection: "row",
    gap: 6,
  },
  authModeChip: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },
  authModeChipActive: {
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderColor: ACCENT,
  },
  authModeChipText: {
    fontFamily: "Inter_500Medium",
    fontSize: 11.5,
    color: SUBTLE,
  },
  authModeChipTextActive: {
    fontFamily: "Inter_600SemiBold",
    color: ACCENT,
  },
  authInput: {
    height: 36,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 8,
    paddingHorizontal: 10,
    backgroundColor: "#FFFFFF",
    fontFamily: "Inter_400Regular",
    fontSize: 12.5,
    color: INK,
  },
  authErrorText: {
    fontFamily: "Inter_500Medium",
    fontSize: 11.5,
    color: CALVIN_COLORS.maroon,
  },
  authSubmitButton: {
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: ACCENT,
    alignItems: "center",
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonDark,
  },
  authSubmitButtonPressed: {
    opacity: 0.9,
  },
  authSubmitButtonDisabled: {
    opacity: 0.6,
  },
  authSubmitButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  filterRow: {
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CALVIN_COLORS.white,
  },
  filterChipActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  filterChipText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: SUBTLE,
  },
  filterChipTextActive: {
    color: "#FFFFFF",
  },
  scrollBody: {
    flex: 1,
    marginTop: 8,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 14,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 16,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EEDC83",
  },
  emptyIcon: {
    fontSize: 26,
    color: GOLD,
    marginBottom: 6,
  },
  emptyTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: INK,
  },
  emptyBody: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    color: SUBTLE,
    textAlign: "center",
    marginTop: 4,
  },
  filteredEmpty: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: SUBTLE,
    paddingVertical: 14,
    textAlign: "center",
  },
  listSection: {
    gap: 8,
  },
  favoriteCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CALVIN_COLORS.white,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: CALVIN_COLORS.ink,
    shadowOpacity: 0.045,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  favoriteMain: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 3,
  },
  favoriteMainPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  kindBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    marginBottom: 2,
  },
  kindBadgeText: {
    fontFamily: "Inter_700Bold",
    fontSize: 9.5,
    letterSpacing: 0.4,
  },
  favoriteTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13.5,
    color: INK,
  },
  favoriteSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 11.5,
    color: SUBTLE,
  },
  removeButton: {
    paddingHorizontal: 12,
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  removeButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  removeButtonText: {
    fontSize: 13,
    color: CALVIN_COLORS.maroon,
    fontFamily: "Inter_600SemiBold",
  },
  quickAddSection: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 16,
    gap: 9,
  },
  quickAddHeading: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    color: ACCENT,
    letterSpacing: 0.15,
  },
  quickAddInput: {
    height: 42,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: CALVIN_COLORS.white,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: INK,
  },
  quickEmpty: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: SUBTLE,
    paddingVertical: 4,
  },
  quickRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CALVIN_COLORS.white,
    gap: 8,
  },
  quickRowPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  quickTextWrap: {
    flex: 1,
  },
  quickTitle: {
    fontFamily: "Inter_500Medium",
    fontSize: 12.5,
    color: INK,
  },
  quickSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: SUBTLE,
  },
  quickActionPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  quickActionPillSaved: {
    backgroundColor: GOLD_BG,
  },
  quickActionText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: ACCENT,
  },
  quickActionTextSaved: {
    color: GOLD,
  },
  drawerFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  clearButton: {
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5C5CC",
    alignItems: "center",
    backgroundColor: CALVIN_COLORS.white,
  },
  clearButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderColor: CALVIN_COLORS.maroon,
  },
  clearButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12.5,
    color: CALVIN_COLORS.maroon,
  },
});
