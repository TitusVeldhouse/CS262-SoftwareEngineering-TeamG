import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { FavoritesProvider } from "../data/favorites-context";
import { AuthProvider } from "../data/auth-context";
import FavoritesDrawer from "../components/FavoritesDrawer";
import { logApiBaseUrlOnce } from "../config/api";

// GestureHandlerRootView wraps the navigator so native gestures work on all routes.
export default function RootLayout() {
  // Development only: print the API origin the app will call.
  useEffect(() => {
    logApiBaseUrlOnce();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <FavoritesProvider>
        <AuthProvider>
          <View style={{ flex: 1 }}>
            <Stack
            screenOptions={{
              // Consistent slide between screens on iOS and Android, with a
              // white background so nothing flashes behind them.
              animation: "slide_from_right",
              animationDuration: 250,
              contentStyle: { backgroundColor: "#FFFFFF" },
            }}
          />
            <FavoritesDrawer />
          </View>
        </AuthProvider>
      </FavoritesProvider>
    </GestureHandlerRootView>
  );
}
