// Strength bar and rule checklist shown under the password field when
// creating an account. It appears while the password field is being typed
// in and each rule ticks green as the password meets it. When the field is
// left, it collapses to one line naming whatever is still missing, or
// disappears if the password is fine.
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import type { PasswordCheck } from "../data/password-strength";

const INK = "#101828";
const SUBTLE = "#5B6472";
const MET = "#16A34A";
const MISSING = "#DC2626";
const TRACK = "#E6EAF0";
const BAR_COLORS = ["#E6EAF0", "#DC2626", "#F59E0B", "#2F7DE1", "#16A34A"];

export function PasswordChecklist({
  check,
  active,
  testID = "password-checklist",
}: {
  check: PasswordCheck;
  /** True while the password field has focus. */
  active: boolean;
  testID?: string;
}) {
  if (!active) {
    const missing = check.rules.filter((rule) => !rule.met);
    if (check.score === 0 || missing.length === 0) return null;
    return (
      <Animated.Text
        entering={FadeIn.duration(150)}
        exiting={FadeOut.duration(150)}
        style={styles.missingText}
        testID={`${testID}-missing`}
      >
        Still needed: {missing.map((rule) => rule.label.toLowerCase()).join(", ")}
      </Animated.Text>
    );
  }

  const barColor = BAR_COLORS[check.score];
  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      style={styles.container}
      testID={testID}
    >
      <View style={styles.barRow}>
        <View style={styles.barTrack}>
          {[1, 2, 3, 4].map((step) => (
            <View
              key={step}
              style={[
                styles.barStep,
                { backgroundColor: step <= check.score ? barColor : TRACK },
              ]}
            />
          ))}
        </View>
        <Text
          style={[styles.strengthLabel, { color: check.score ? barColor : SUBTLE }]}
          testID={`${testID}-strength`}
        >
          {check.strength || "Password strength"}
        </Text>
      </View>

      {check.rules.map((rule) => (
        <View
          key={rule.id}
          style={styles.ruleRow}
          testID={`${testID}-${rule.id}`}
          accessibilityLabel={`${rule.label}: ${rule.met ? "done" : "not yet"}`}
          accessibilityState={{ checked: rule.met }}
        >
          <Text style={[styles.ruleIcon, rule.met && styles.ruleMet]}>
            {rule.met ? "✓" : "○"}
          </Text>
          <Text style={[styles.ruleText, rule.met && styles.ruleMet]}>
            {rule.label}
          </Text>
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 4,
    marginTop: 2,
  },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 2,
  },
  barTrack: {
    flex: 1,
    flexDirection: "row",
    gap: 4,
  },
  barStep: {
    flex: 1,
    height: 5,
    borderRadius: 3,
  },
  strengthLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11.5,
    minWidth: 54,
    textAlign: "right",
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  ruleIcon: {
    width: 14,
    fontSize: 12,
    color: SUBTLE,
    textAlign: "center",
  },
  ruleText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: INK,
  },
  ruleMet: {
    color: MET,
  },
  missingText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 16,
    color: MISSING,
    marginTop: 2,
  },
});
