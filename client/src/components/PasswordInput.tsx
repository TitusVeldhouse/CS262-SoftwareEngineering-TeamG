// A password box with an eye button that shows or hides what was typed.
// Takes the same props as TextInput; `style` styles the box itself.
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";

const ICON = "#5B6472";
const BUTTON_WIDTH = 40;

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"
        stroke={ICON}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={ICON} strokeWidth={1.8} />
      {crossed && (
        <Line
          x1={3}
          y1={3}
          x2={21}
          y2={21}
          stroke={ICON}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      )}
    </Svg>
  );
}

export function PasswordInput({
  style,
  testID,
  ...inputProps
}: Omit<TextInputProps, "secureTextEntry" | "style"> & {
  style?: StyleProp<TextStyle>;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.wrapper}>
      <TextInput
        {...inputProps}
        testID={testID}
        style={[style, styles.inputWithButton]}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Pressable
        testID={testID ? `${testID}-visibility` : undefined}
        accessibilityRole="button"
        accessibilityLabel={visible ? "Hide password" : "Show password"}
        hitSlop={6}
        onPress={() => setVisible((v) => !v)}
        style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}
      >
        <EyeIcon crossed={visible} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "relative",
    justifyContent: "center",
  },
  inputWithButton: {
    paddingRight: BUTTON_WIDTH + 4,
  },
  toggle: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: BUTTON_WIDTH,
    alignItems: "center",
    justifyContent: "center",
  },
  togglePressed: {
    opacity: 0.6,
  },
});
