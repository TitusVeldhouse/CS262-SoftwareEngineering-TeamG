import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, useRouter, type Href } from "expo-router";
import { useAuth } from "../data/auth-context";
import { PasswordInput } from "../components/PasswordInput";
import { CALVIN_COLORS } from "../theme/colors";

const CALVIN_FINDER_MARK = require("../../assets/images/calvin-finder-mark.png");

export default function LoginScreen() {
  const router = useRouter();
  const { login, isLoading, error, clearError, continueAsGuest } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async () => {
    clearError();
    const ok = await login(email.trim(), password);
    if (ok) {
      // Return to the map that is already open instead of stacking a new one.
      router.dismissTo("/");
    }
  };

  const handleGoToSignup = () => {
    clearError();
    router.push("/signup" as Href);
  };

  const handleContinueAsGuest = () => {
    continueAsGuest();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleBack = () => {
    clearError();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.keyboardContainer}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        testID="login-screen"
      >
        <Stack.Screen options={{ headerShown: false, animation: "slide_from_bottom" }} />

        <View style={styles.header}>
          <Pressable
            testID="login-back-button"
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
            onPress={handleBack}
          >
            <Text style={styles.backButtonText}>‹ Back</Text>
          </Pressable>

          <View style={styles.headerBrand}>
            <Image
              source={CALVIN_FINDER_MARK}
              style={{ width: 38, height: 38 }}
              resizeMode="contain"
              accessibilityLabel="Calvin Finder logo"
            />
            <View style={styles.headerBrandCopy}>
              <Text style={styles.headerTitle}>Calvin Finder</Text>
              <Text style={styles.headerEyebrow}>CAMPUS NAVIGATOR</Text>
            </View>
          </View>

          <View style={styles.headerPlaceholder} />
        </View>

        <View style={styles.card}>
          <View style={styles.cardAccent} />

          <View style={styles.avatarHeader}>
            <View style={styles.avatarCircle}>
              <Image
                source={CALVIN_FINDER_MARK}
                style={{ width: 48, height: 48 }}
                resizeMode="contain"
                accessibilityLabel="Calvin Finder mark"
              />
            </View>
            <Text style={styles.eyebrow}>WELCOME TO CALVIN FINDER</Text>
            <Text style={styles.title}>Welcome Back</Text>
            <Text style={styles.subtitle}>
              Log in to sync your saved campus favorites and access them anywhere.
            </Text>
          </View>

          {error && (
            <View style={styles.errorBanner} testID="login-error-banner">
              <Text style={styles.errorText} testID="login-error-text">
                {error}
              </Text>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
            <TextInput
              testID="login-email-input"
              accessibilityLabel="Email address"
              style={styles.input}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (error) clearError();
              }}
              placeholder="e.g. name@calvin.edu"
              placeholderTextColor={CALVIN_COLORS.subtle}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>PASSWORD</Text>
            <PasswordInput
              testID="login-password-input"
              accessibilityLabel="Password"
              style={styles.input}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (error) clearError();
              }}
              placeholder="Enter your password"
              placeholderTextColor={CALVIN_COLORS.subtle}
            />
          </View>

          <Pressable
            testID="login-submit-button"
            accessibilityRole="button"
            disabled={isLoading || !email.trim() || !password}
            style={({ pressed }) => [
              styles.submitButton,
              pressed && styles.submitButtonPressed,
              (isLoading || !email.trim() || !password) && styles.submitButtonDisabled,
            ]}
            onPress={handleLogin}
          >
            {isLoading ? (
              <ActivityIndicator color={CALVIN_COLORS.white} size="small" />
            ) : (
              <Text style={styles.submitButtonText}>Log In</Text>
            )}
          </Pressable>

          <View style={styles.signupPromptRow} testID="login-signup-prompt">
            <Text style={styles.promptText}>Haven&apos;t made an account yet? Click{" "}</Text>
            <Pressable
              testID="login-signup-link"
              accessibilityRole="link"
              accessibilityLabel="Sign up for an account"
              onPress={handleGoToSignup}
              style={({ pressed }) => pressed && styles.linkPressed}
            >
              <Text style={styles.linkText}>HERE!</Text>
            </Pressable>
          </View>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable
            testID="login-continue-guest-button"
            accessibilityRole="button"
            accessibilityLabel="Continue as guest"
            style={({ pressed }) => [
              styles.guestContinueButton,
              pressed && styles.guestContinueButtonPressed,
            ]}
            onPress={handleContinueAsGuest}
          >
            <Text style={styles.guestContinueButtonText}>Continue as Guest</Text>
          </Pressable>

          <Text style={styles.footerNote}>YOUR CAMPUS, A LITTLE CLOSER.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: CALVIN_COLORS.surface,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 48,
    paddingBottom: 36,
    alignItems: "center",
  },
  header: {
    width: "100%",
    maxWidth: 440,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 28,
  },
  backButton: {
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: CALVIN_COLORS.white,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    justifyContent: "center",
  },
  backButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  backButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: CALVIN_COLORS.maroon,
  },
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flex: 1,
  },
  headerBrandCopy: {
    alignItems: "flex-start",
  },
  headerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: CALVIN_COLORS.maroon,
  },
  headerEyebrow: {
    marginTop: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 8,
    letterSpacing: 1.1,
    color: CALVIN_COLORS.goldDark,
  },
  headerPlaceholder: {
    width: 60,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: CALVIN_COLORS.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    padding: 24,
    paddingTop: 28,
    overflow: "hidden",
    shadowColor: CALVIN_COLORS.maroonDark,
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
    gap: 18,
  },
  cardAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 5,
    backgroundColor: CALVIN_COLORS.maroon,
  },
  avatarHeader: {
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  avatarCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 1.5,
    color: CALVIN_COLORS.goldDark,
    textAlign: "center",
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 27,
    color: CALVIN_COLORS.ink,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 21,
    color: CALVIN_COLORS.subtle,
    textAlign: "center",
    maxWidth: 310,
  },
  errorBanner: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 13,
  },
  errorText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: "#B42318",
    textAlign: "center",
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 11,
    letterSpacing: 0.8,
    color: CALVIN_COLORS.ink,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    borderRadius: 13,
    paddingHorizontal: 15,
    backgroundColor: CALVIN_COLORS.surface,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: CALVIN_COLORS.ink,
  },
  submitButton: {
    minHeight: 54,
    borderRadius: 13,
    backgroundColor: CALVIN_COLORS.maroon,
    borderBottomWidth: 3,
    borderBottomColor: CALVIN_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  submitButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonDark,
    opacity: 0.94,
  },
  submitButtonDisabled: {
    opacity: 0.52,
  },
  submitButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: CALVIN_COLORS.white,
    letterSpacing: 0.2,
  },
  signupPromptRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 0,
    flexWrap: "wrap",
  },
  promptText: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: CALVIN_COLORS.subtle,
  },
  linkText: {
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    color: CALVIN_COLORS.maroon,
    textDecorationLine: "underline",
    textDecorationColor: CALVIN_COLORS.gold,
  },
  linkPressed: {
    opacity: 0.7,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 0,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: CALVIN_COLORS.border,
  },
  dividerText: {
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 1.2,
    color: CALVIN_COLORS.subtle,
  },
  guestContinueButton: {
    minHeight: 50,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
    backgroundColor: CALVIN_COLORS.maroonLight,
    alignItems: "center",
    justifyContent: "center",
  },
  guestContinueButtonPressed: {
    backgroundColor: CALVIN_COLORS.goldLight,
    borderColor: CALVIN_COLORS.gold,
  },
  guestContinueButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: CALVIN_COLORS.maroon,
  },
  footerNote: {
    marginTop: 0,
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 1.4,
    textAlign: "center",
    color: CALVIN_COLORS.goldDark,
  },
});
