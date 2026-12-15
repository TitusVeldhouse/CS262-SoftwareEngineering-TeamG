import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useRouter, type Href } from "expo-router";
import { useAuth } from "../data/auth-context";
import { useFavorites } from "../data/favorites-context";
import { CALVIN_COLORS } from "../theme/colors";

const LOGO_MARK = require("../../assets/images/calvin-finder-mark.png");

function getInitials(name?: string, email?: string): string {
  const source = (name && name.trim()) || (email && email.split("@")[0]) || "U";
  const words = source.trim().split(/\s+/);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function AccountScreen() {
  const router = useRouter();
  const { user, profile, isAuthenticated, logout } = useAuth();
  const { favorites } = useFavorites();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleSignOut = async () => {
    await logout();
    router.dismissTo("/");
  };

  const displayName = profile?.display_name || user?.email?.split("@")[0] || "User";
  const initials = getInitials(profile?.display_name, user?.email);

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      testID="account-screen"
    >
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable
          testID="account-back-button"
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          onPress={handleBack}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>
        <View style={styles.headerBrand}>
          <Image
            source={LOGO_MARK}
            style={styles.brandMark}
            resizeMode="contain"
            accessibilityLabel="CalvinFinder logo"
          />
          <Text style={styles.headerTitle}>Account</Text>
        </View>
        <View style={styles.headerPlaceholder} />
      </View>

      <View style={styles.content}>
        <View style={styles.intro}>
          <Text style={styles.eyebrow}>YOUR CALVINFINDER</Text>
          <Text style={styles.pageTitle}>Profile</Text>
          <Text style={styles.pageSubtitle}>
            Manage your account and keep your favorite campus places close.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.profilePanel}>
            <View style={styles.profileTopRow}>
              <View style={styles.avatarCircle} testID="account-avatar-circle">
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
              <View style={styles.profileIdentity}>
                <Text style={styles.displayName} testID="account-display-name" numberOfLines={2}>
                  {displayName}
                </Text>
                <Text style={styles.email} testID="account-email" numberOfLines={2}>
                  {user?.email || "Guest Account"}
                </Text>
              </View>
              <View style={styles.goldAccent} />
            </View>
            <View style={[styles.syncBadge, !isAuthenticated && styles.guestBadge]} testID="account-sync-badge">
              <View style={[styles.statusDot, !isAuthenticated && styles.guestStatusDot]} />
              <Text style={[styles.syncBadgeText, !isAuthenticated && styles.guestBadgeText]}>
                {isAuthenticated ? "Account Synced" : "Guest Mode"}
              </Text>
            </View>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <View style={styles.statIconWrap}>
                <Text style={styles.statIcon}>★</Text>
              </View>
              <Text style={styles.statValue} testID="account-favorites-count">
                {favorites.length}
              </Text>
              <Text style={styles.statLabel}>Saved favorites</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCard}>
              <View style={styles.statIconWrap}>
                <Text style={styles.statIcon}>◉</Text>
              </View>
              <Text style={styles.statValue}>{isAuthenticated ? "Active" : "Guest"}</Text>
              <Text style={styles.statLabel}>Account status</Text>
            </View>
          </View>

          <View style={styles.detailRow}>
            <View style={styles.detailTextWrap}>
              <Text style={styles.infoLabel}>Account type</Text>
              <Text style={styles.infoValue}>
                {isAuthenticated ? "CalvinFinder account" : "Local guest account"}
              </Text>
            </View>
            <View style={styles.detailPill}>
              <Text style={styles.detailPillText}>{isAuthenticated ? "SYNCED" : "LOCAL"}</Text>
            </View>
          </View>

          {isAuthenticated ? (
            <Pressable
              testID="account-sign-out-button"
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              style={({ pressed }) => [styles.signOutButton, pressed && styles.signOutButtonPressed]}
              onPress={handleSignOut}
            >
              <Text style={styles.signOutIcon}>↪</Text>
              <Text style={styles.signOutButtonText}>Sign Out</Text>
            </Pressable>
          ) : (
            <Pressable
              testID="account-login-redirect-button"
              accessibilityRole="button"
              accessibilityLabel="Log in"
              style={({ pressed }) => [styles.loginButton, pressed && styles.primaryPressed]}
              onPress={() => router.push("/login" as Href)}
            >
              <Text style={styles.loginButtonText}>Log In to Account</Text>
              <Text style={styles.loginButtonArrow}>→</Text>
            </Pressable>
          )}

          <Pressable
            testID="account-goto-finder-button"
            accessibilityRole="button"
            accessibilityLabel="Go to campus map"
            style={({ pressed }) => [styles.mapButton, pressed && styles.mapButtonPressed]}
            onPress={() => router.push("/finder" as Href)}
          >
            <Text style={styles.mapButtonIcon}>⌖</Text>
            <Text style={styles.mapButtonText}>Open Campus Map</Text>
          </Pressable>
        </View>

        <Text style={styles.footerText}>Made for the Calvin University community.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    backgroundColor: CALVIN_COLORS.surface,
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 32,
    alignItems: "center",
  },
  header: {
    width: "100%",
    maxWidth: 440,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CALVIN_COLORS.white,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
  },
  backButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 27,
    lineHeight: 29,
    color: CALVIN_COLORS.maroon,
    marginTop: -2,
  },
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  brandMark: {
    width: 31,
    height: 31,
  },
  headerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: CALVIN_COLORS.ink,
  },
  headerPlaceholder: {
    width: 42,
  },
  content: {
    width: "100%",
    maxWidth: 440,
    gap: 18,
  },
  intro: {
    gap: 5,
    marginBottom: 2,
  },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 1.8,
    color: CALVIN_COLORS.goldDark,
  },
  pageTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 30,
    lineHeight: 36,
    color: CALVIN_COLORS.maroon,
  },
  pageSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 21,
    color: CALVIN_COLORS.subtle,
    maxWidth: 340,
  },
  card: {
    width: "100%",
    backgroundColor: CALVIN_COLORS.white,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    padding: 18,
    gap: 16,
    shadowColor: CALVIN_COLORS.maroonDark,
    shadowOpacity: 0.07,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 7 },
    elevation: 3,
  },
  profilePanel: {
    backgroundColor: CALVIN_COLORS.maroon,
    borderRadius: 18,
    padding: 18,
    gap: 14,
    overflow: "hidden",
  },
  profileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  avatarCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: CALVIN_COLORS.gold,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    fontFamily: "Inter_700Bold",
    fontSize: 21,
    color: CALVIN_COLORS.maroonDark,
  },
  profileIdentity: {
    flex: 1,
    gap: 4,
  },
  displayName: {
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    color: CALVIN_COLORS.white,
  },
  email: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    color: "#F3DDE1",
  },
  goldAccent: {
    position: "absolute",
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 14,
    borderColor: "rgba(243,205,0,0.13)",
    right: -46,
    top: -48,
  },
  syncBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  guestBadge: {
    backgroundColor: "rgba(243,205,0,0.16)",
    borderColor: "rgba(243,205,0,0.32)",
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: CALVIN_COLORS.gold,
  },
  guestStatusDot: {
    backgroundColor: CALVIN_COLORS.gold,
  },
  syncBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: CALVIN_COLORS.white,
  },
  guestBadgeText: {
    color: CALVIN_COLORS.gold,
  },
  statsRow: {
    flexDirection: "row",
    alignItems: "stretch",
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderRadius: 16,
    paddingVertical: 13,
  },
  statCard: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  statIconWrap: {
    width: 29,
    height: 29,
    borderRadius: 10,
    backgroundColor: CALVIN_COLORS.goldLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  statIcon: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: CALVIN_COLORS.maroon,
  },
  statValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: CALVIN_COLORS.maroon,
  },
  statLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 10.5,
    color: CALVIN_COLORS.subtle,
    textAlign: "center",
  },
  statDivider: {
    width: 1,
    backgroundColor: CALVIN_COLORS.border,
    marginVertical: 5,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 3,
    paddingBottom: 3,
  },
  detailTextWrap: {
    gap: 3,
  },
  infoLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: CALVIN_COLORS.subtle,
  },
  infoValue: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: CALVIN_COLORS.ink,
  },
  detailPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 7,
    backgroundColor: CALVIN_COLORS.goldLight,
  },
  detailPillText: {
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 0.8,
    color: CALVIN_COLORS.goldDark,
  },
  signOutButton: {
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderWidth: 1,
    borderColor: "#E8C9D0",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  signOutButtonPressed: {
    backgroundColor: "#F0DDE1",
  },
  signOutIcon: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: CALVIN_COLORS.maroon,
  },
  signOutButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    color: CALVIN_COLORS.maroon,
  },
  loginButton: {
    minHeight: 49,
    borderRadius: 13,
    backgroundColor: CALVIN_COLORS.maroon,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonDark,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryPressed: {
    backgroundColor: CALVIN_COLORS.maroonDark,
  },
  loginButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    color: CALVIN_COLORS.white,
  },
  loginButtonArrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    color: CALVIN_COLORS.gold,
  },
  mapButton: {
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: "#E9D78B",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  mapButtonPressed: {
    backgroundColor: "#F8EDB6",
  },
  mapButtonIcon: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: CALVIN_COLORS.maroon,
  },
  mapButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    color: CALVIN_COLORS.maroon,
  },
  footerText: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    lineHeight: 16,
    color: CALVIN_COLORS.subtle,
    textAlign: "center",
    marginTop: 1,
  },
  pressed: {
    opacity: 0.78,
  },
});
