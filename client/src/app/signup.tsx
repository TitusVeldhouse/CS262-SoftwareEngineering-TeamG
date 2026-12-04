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
import { checkPassword } from "../data/password-strength";
import { PasswordChecklist } from "../components/PasswordChecklist";
import { CALVIN_COLORS } from "../theme/colors";

const CALVIN_FINDER_MARK = require("../../assets/images/calvin-finder-mark.png");

export default function SignupScreen() {
  const router = useRouter();
  const { register, isLoading, error, clearError } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);

  const passwordCheck = checkPassword(password, email);
  const canSubmit = !isLoading && Boolean(email.trim()) && passwordCheck.ok;

  const handleSignup = async () => {
    clearError();
    const ok = await register(email.trim(), password, displayName.trim());
    if (ok) {
      // Return to the map that is already open instead of stacking a new one.
      router.dismissTo("/");
    }
  };

  const handleGoToLogin = () => {
    clearError();
    router.push("/login" as Href);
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
        testID="signup-screen"
      >
        <Stack.Screen options={{ headerShown: false, animation: "slide_from_bottom" }} />

        <View style={styles.header}>
          <Pressable
            testID="signup-back-button"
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
            <Text style={styles.eyebrow}>JOIN THE CALVIN COMMUNITY</Text>
            <Text style={styles.title}>Create an Account</Text>
            <Text style={styles.subtitle}>
              Save your favorite places and keep your campus shortcuts with you across devices.
            </Text>
          </View>

          {error && (
            <View style={styles.errorBanner} testID="signup-error-banner">
              <Text style={styles.errorText} testID="signup-error-text">
                {error}
              </Text>
            </View>
          )}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
            <TextInput
              testID="signup-display-name-input"
              accessibilityLabel="Display name"
              style={styles.input}
              value={displayName}
              onChangeText={(text) => {
                setDisplayName(text);
                if (error) clearError();
              }}
              placeholder="e.g. Titus"
              placeholderTextColor={CALVIN_COLORS.subtle}
              autoCorrect={false}
              returnKeyType="next"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
            <TextInput
              testID="signup-email-input"
              accessibilityLabel="Email address"
              style={styles.input}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                if (error) clearError();
              }}
              placeholder="e.g. student@calvin.edu"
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
              testID="signup-password-input"
              accessibilityLabel="Password"
              style={styles.input}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (error) clearError();
              }}
              placeholder="Create a strong password"
              placeholderTextColor={CALVIN_COLORS.subtle}
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={128}
              onFocus={() => setIsPasswordFocused(true)}
              onBlur={() => setIsPasswordFocused(false)}
            />
            <PasswordChecklist
              check={passwordCheck}
              active={isPasswordFocused}
              testID="signup-password-checklist"
            />
          </View>

          <Pressable
            testID="signup-submit-button"
            accessibilityRole="button"
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.submitButton,
              pressed && styles.submitButtonPressed,
              !canSubmit && styles.submitButtonDisabled,
            ]}
            onPress={handleSignup}
          >
            {isLoading ? (
              <ActivityIndicator color={CALVIN_COLORS.white} size="small" />
            ) : (
              <Text style={styles.submitButtonText}>
                Create Account & Save Favorites
              </Text>
            )}
          </Pressable>

          <View style={styles.loginPromptRow} testID="signup-login-prompt">
            <Text style={styles.promptText}>Already have an account? Click </Text>
            <Pressable
              testID="signup-login-link"
              accessibilityRole="link"
              accessibilityLabel="Log in to existing account"
              onPress={handleGoToLogin}
              style={({ pressed }) => pressed && styles.linkPressed}
            >
              <Text style={styles.linkText}>HERE!</Text>
            </Pressable>
          </View>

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
    paddingHorizontal: 12,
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
    textAlign: "center",
  },
  loginPromptRow: {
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
  footerNote: {
    marginTop: 0,
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 1.4,
    textAlign: "center",
    color: CALVIN_COLORS.goldDark,
  },
});
