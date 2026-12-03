jest.setTimeout(30000);

// Font loading depends on a native asset fetch that never resolves in the
// Jest environment, so tests would be stuck on each screen's loading state.
// Report fonts as already loaded instead.
jest.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true],
  Inter_400Regular: "Inter_400Regular",
  Inter_500Medium: "Inter_500Medium",
  Inter_600SemiBold: "Inter_600SemiBold",
  Inter_700Bold: "Inter_700Bold",
  Inter_800ExtraBold: "Inter_800ExtraBold",
}));

// Reanimated's native worklet runtime is not available under Jest. This stand-in
// applies animated values immediately and ignores enter/exit animations.
// expo-router/testing-library re-mocks Reanimated with "react-native-reanimated/mock",
// which fails to load here, so both names get this stand-in.
jest.mock("react-native-reanimated", () => mockReanimated());
jest.mock("react-native-reanimated/mock", () => mockReanimated());
function mockReanimated() {
  const { View, Text, ScrollView, Image } = require("react-native");
  // FadeIn.duration(200).delay(50)... -> any chain of builder calls works.
  const layoutAnimation = new Proxy(function layoutAnimation() {}, {
    get: (target, prop) => (prop === "prototype" ? target.prototype : () => layoutAnimation),
  });
  const sharedValue = (init) => {
    let value = init;
    return {
      get: () => value,
      set: (next) => {
        value = next;
      },
      get value() {
        return value;
      },
      set value(next) {
        value = next;
      },
    };
  };
  const Animated = {
    View,
    Text,
    ScrollView,
    Image,
    createAnimatedComponent: (component) => component,
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: sharedValue,
    useAnimatedStyle: (fn) => fn(),
    useDerivedValue: (fn) => sharedValue(fn()),
    withTiming: (toValue) => toValue,
    withSpring: (toValue) => toValue,
    withDecay: () => 0,
    runOnJS: (fn) => fn,
    FadeIn: layoutAnimation,
    FadeOut: layoutAnimation,
    FadeInDown: layoutAnimation,
    FadeInUp: layoutAnimation,
    FadeOutDown: layoutAnimation,
    FadeOutUp: layoutAnimation,
  };
}

// Gestures can't be driven from Jest; keep the real root view but make
// GestureDetector a pass-through and gesture builders chainable no-ops.
jest.mock("react-native-gesture-handler", () => {
  const actual = jest.requireActual("react-native-gesture-handler");
  const gesture = new Proxy({}, { get: () => () => gesture });
  return {
    ...actual,
    GestureDetector: ({ children }) => children,
    Gesture: new Proxy({}, { get: () => () => gesture }),
  };
});
