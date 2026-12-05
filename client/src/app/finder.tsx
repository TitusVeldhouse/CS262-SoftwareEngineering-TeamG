// Finder screen (route "/finder"). Keeps campus map coordinates and visual
// metadata locally while loading point-of-interest counts from the API.
import { useState, useEffect, useRef, type ComponentRef } from "react";
import {
  Text,
  Image,
  View,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut } from "react-native-reanimated";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import {
  LOCATIONS,
  CAMPUS_TO_MANIFEST_BUILDINGS,
  POINTS_OF_INTEREST,
  type LocationName,
  type PointOfInterest,
} from "../data/campus-places";
import { useFavorites } from "../data/favorites-context";
import { useAuth } from "../data/auth-context";
import {
  buildBuildingFavorite,
  buildPoiFilterFavorite,
} from "../data/favorites";
import {
  FLOOR_POIS,
  getPoisInBuilding,
  POI_FILTER_TYPES,
} from "../data/points-of-interest";
import { BUILDINGS } from "../data/room-search-data";
import { FavoritesToggleButton } from "../components/FavoritesDrawer";
import { UserAvatarButton } from "../components/UserAvatarButton";
import ZoomableMap, {
  MapMarker,
  useZoomReveal,
  type MapFocus,
} from "../components/ZoomableMap";
import { CALVIN_COLORS } from "../theme/colors";

export { LOCATIONS, CAMPUS_TO_MANIFEST_BUILDINGS, POINTS_OF_INTEREST };

// CalvinFinder brand palette: maroon leads, gold is the accent.
const ACCENT = CALVIN_COLORS.maroon;
const INK = CALVIN_COLORS.ink;
const SUBTLE = CALVIN_COLORS.subtle;
const CARD_BG = CALVIN_COLORS.surface;
const BORDER = CALVIN_COLORS.border;
const CAMPUS_MAP_IMAGE = require("../../assets/images/campus-map.png");
const CALVIN_FINDER_MARK = require("../../assets/images/calvin-finder-mark.png");
const CAMPUS_MAP_WIDTH = 2479;
const CAMPUS_MAP_HEIGHT = 1944;

// Zoom used when the map opens or jumps to the Quad; the buildings with
// pins sit in the middle third of the campus image.
const START_ZOOM = 2.2;
// Selecting a building zooms in at least this far.
const SELECT_ZOOM = 1.8;

// Chip counts come from the floor-plan data (the same spots that get
// highlighted on the floor plans), so the number always matches what the
// floor plans show. Filters with nothing mapped yet are hidden.
const POI_COUNTS = Object.fromEntries(
  POINTS_OF_INTEREST.map((poi) => [
    poi,
    FLOOR_POIS.filter((item) => item.type === POI_FILTER_TYPES[poi]).length,
  ]),
) as Record<PointOfInterest, number>;
const VISIBLE_POIS = POINTS_OF_INTEREST.filter((poi) => POI_COUNTS[poi] > 0);

// Building names appear next to the pins once the whole map is at least this
// wide on screen, so neighbouring labels don't pile on top of each other.
const PIN_LABEL_MAP_WIDTH = 2600;
const PIN_LABEL_INITIAL_WIDTH = 300;
const PIN_LABEL_HORIZONTAL_INSET = 18;

const POI_SINGULAR: Record<PointOfInterest, string> = {
  Restrooms: "restroom",
  Printers: "printer",
  "Water Fountains": "water fountain",
  "Vending Machines": "vending machine",
};

const SORTED_LOCATIONS = [...LOCATIONS].sort((a, b) => a.name.localeCompare(b.name));

function pointOf(name: LocationName) {
  const loc = LOCATIONS.find((l) => l.name === name) ?? LOCATIONS[0];
  return { x: parseFloat(loc.left) / 100, y: parseFloat(loc.top) / 100 };
}

// Every word typed must appear in the building's campus or catalog name.
function matchesQuery(name: LocationName, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${name} ${CAMPUS_TO_MANIFEST_BUILDINGS[name] ?? ""}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

// Small building name under a pin, shown once the map is zoomed in enough.
function PinName({ name }: { name: string }) {
  const revealStyle = useZoomReveal(PIN_LABEL_MAP_WIDTH);
  return (
    <Animated.View pointerEvents="none" style={[styles.pinName, revealStyle]}>
      <Text style={styles.pinNameText} numberOfLines={2}>
        {name}
      </Text>
    </Animated.View>
  );
}

function SelectedPinLabel({ name }: { name: string }) {
  const [textWidth, setTextWidth] = useState<number | null>(null);
  const width =
    textWidth === null
      ? PIN_LABEL_INITIAL_WIDTH
      : Math.ceil(textWidth + PIN_LABEL_HORIZONTAL_INSET);

  return (
    <View
      testID={`pin-label-${name}`}
      style={[
        styles.pinLabelBadge,
        {
          width,
          left: "50%",
          transform: [{ translateX: -width / 2 }],
          opacity: textWidth === null ? 0 : 1,
        },
      ]}
    >
      <Text
        style={styles.pinLabelText}
        numberOfLines={1}
        onLayout={({ nativeEvent }) => {
          const nextWidth = Math.ceil(nativeEvent.layout.width);
          setTextWidth((current) => (current === nextWidth ? current : nextWidth));
        }}
      >
        {name}
      </Text>
    </View>
  );
}

export default function Finder() {
  const router = useRouter();
  const params = useLocalSearchParams<{ building?: string; poi?: string }>();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { isAuthenticated, profile, user } = useAuth();
  const { width: windowWidth } = useWindowDimensions();
  const compactHeader = windowWidth < 480;

  // Resolve matching location name if provided via route params
  const resolveBuilding = (buildingParam?: string): LocationName | null => {
    if (!buildingParam) return null;
    const match = LOCATIONS.find(
      (l) =>
        l.name.toLowerCase() === buildingParam.toLowerCase() ||
        CAMPUS_TO_MANIFEST_BUILDINGS[l.name]?.toLowerCase() ===
          buildingParam.toLowerCase(),
    );
    return match ? (match.name as LocationName) : null;
  };

  const resolvePoi = (poiParam?: string): PointOfInterest | null => {
    if (!poiParam) return null;
    const match = VISIBLE_POIS.find(
      (p) => p.toLowerCase() === poiParam.toLowerCase(),
    );
    return match ?? null;
  };

  const initialSelection = resolveBuilding(params.building) ?? LOCATIONS[0].name;
  const initialPoi = resolvePoi(params.poi);

  // Which location is highlighted on the map / shown in the result card.
  const [selected, setSelected] = useState<LocationName>(initialSelection);

  // Where the map should center; bumping `key` re-runs the animation.
  const [focus, setFocus] = useState<MapFocus>(() => ({
    ...pointOf(initialSelection),
    scale: START_ZOOM,
    key: 0,
  }));
  const focusOn = (name: LocationName, scale?: number) =>
    setFocus((prev) => ({ ...pointOf(name), scale, key: Number(prev.key) + 1 }));

  const selectLocation = (name: LocationName) => {
    setSelected(name);
    focusOn(name);
  };

  // Building search: `open` shows the search box and results list.
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const closeSearch = () => {
    setOpen(false);
    setQuery("");
  };
  // autoFocus alone misses on web because the panel mounts mid-animation.
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => searchInputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [open]);
  const searchResults = SORTED_LOCATIONS.filter((loc) => matchesQuery(loc.name, query));

  // Which POI checkboxes are currently checked. A Set makes toggling and
  // membership checks (`.has`) simple, since order doesn't matter here.
  const [activePois, setActivePois] = useState<Set<PointOfInterest>>(() =>
    initialPoi ? new Set([initialPoi]) : new Set(),
  );
  const [prevParamBuilding, setPrevParamBuilding] = useState(params.building);
  const [prevParamPoi, setPrevParamPoi] = useState(params.poi);

  if (params.building !== prevParamBuilding) {
    setPrevParamBuilding(params.building);
    const matched = resolveBuilding(params.building);
    if (matched) {
      // Route parameters control this selection when navigating from a floor plan.
      setSelected(matched);
      setFocus((prev) => ({ ...pointOf(matched), key: Number(prev.key) + 1 }));
    }
  }

  if (params.poi !== prevParamPoi) {
    setPrevParamPoi(params.poi);
    const matchedPoi = resolvePoi(params.poi);
    if (matchedPoi && !activePois.has(matchedPoi)) {
      const next = new Set(activePois);
      next.add(matchedPoi);
      setActivePois(next);
    }
  }

  // Short message after signing in or out, so the change is noticeable.
  const [toast, setToast] = useState<string | null>(null);
  const prevAuthenticated = useRef(isAuthenticated);
  const mountedAt = useRef(0);
  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);
  useEffect(() => {
    if (prevAuthenticated.current === isAuthenticated) return;
    prevAuthenticated.current = isAuthenticated;
    // Ignore a saved session being restored right after launch.
    if (Date.now() - mountedAt.current < 1500) return;
    const name = profile?.display_name || user?.email?.split("@")[0];
    setToast(isAuthenticated ? `Signed in${name ? ` as ${name}` : ""}` : "Signed out");
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [isAuthenticated, profile?.display_name, user?.email]);

  // Flips a single POI's checked state without mutating the previous Set.
  const togglePoi = (poi: PointOfInterest) => {
    setActivePois((prev) => {
      const next = new Set(prev);
      if (next.has(poi)) {
        next.delete(poi);
      } else {
        next.add(poi);
      }
      return next;
    });
  };

  // Custom fonts load asynchronously; render an empty placeholder until
  // they're ready so text doesn't flash in the default system font first.
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (!fontsLoaded) {
    return <View style={styles.container} testID="finder-loading" />;
  }

  // Look up the full location record for whichever name is selected, so we
  // can show its details in the result card below.
  const activeLocation = LOCATIONS.find((l) => l.name === selected);
  const manifestBuildingName = CAMPUS_TO_MANIFEST_BUILDINGS[selected];

  // The first checked filter that has floor-plan data is passed to the floor
  // plan so it can highlight those spots (e.g. restrooms).
  const floorPlanParams = (locationName: string) => {
    const building = CAMPUS_TO_MANIFEST_BUILDINGS[locationName];
    const poi = POINTS_OF_INTEREST.find((p) => activePois.has(p));
    return poi ? { building, poi: POI_FILTER_TYPES[poi] } : { building };
  };

  // One short line per checked filter, e.g. "10 restrooms · Levels 0, 1, 2, 3".
  const floorPlanPoiText = (() => {
    if (!manifestBuildingName || activePois.size === 0) return null;
    return POINTS_OF_INTEREST.filter((p) => activePois.has(p))
      .map((poi) => {
        const found = getPoisInBuilding(manifestBuildingName, POI_FILTER_TYPES[poi]);
        if (found.length === 0) return `No ${poi.toLowerCase()} mapped yet`;
        const floors = Array.from(new Set(found.map((item) => item.floor)))
          .map((floor) => floor.replace(/^Level\s+/i, ""))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const noun = found.length === 1 ? POI_SINGULAR[poi] : poi.toLowerCase();
        const levels = `${floors.length === 1 ? "Level" : "Levels"} ${floors.join(", ")}`;
        return `${found.length} ${noun} · ${levels}`;
      })
      .join("\n");
  })();

  const floorCount =
    BUILDINGS.find((b) => b.name === manifestBuildingName)?.floors.length ?? 0;
  const buildingSubtitle = manifestBuildingName
    ? `${floorCount} ${floorCount === 1 ? "floor" : "floors"}`
    : "No floor plans yet";

  const openFloorPlan = (locationName: string) =>
    router.push({ pathname: "/room-search", params: floorPlanParams(locationName) });

  // Use the same alphabetical order as search so next/previous navigation is predictable.
  const selectedLocationIndex = Math.max(
    0,
    SORTED_LOCATIONS.findIndex((location) => location.name === selected),
  );
  const navigateLocation = (direction: -1 | 1) => {
    const nextIndex =
      (selectedLocationIndex + direction + SORTED_LOCATIONS.length) %
      SORTED_LOCATIONS.length;
    selectLocation(SORTED_LOCATIONS[nextIndex].name);
  };

  return (
    <View style={styles.container} testID="finder-screen">
      {/* Hide the default expo-router header; this screen has its own. */}
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <Image
            source={CALVIN_FINDER_MARK}
            style={{ width: 42, height: 42 }}
            resizeMode="contain"
            accessibilityLabel="Calvin Finder logo"
          />
          <View style={styles.headerBrandText}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Calvin Finder
            </Text>
            <Text style={styles.headerEyebrow}>CAMPUS NAVIGATOR</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <FavoritesToggleButton compact={compactHeader} />
          <UserAvatarButton compact={compactHeader} />
        </View>
      </View>

      {/* Horizontally scrollable checklist: tapping a POI toggles its
          checkbox via togglePoi; tapping its star saves it to Favorites. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.poiNav}
        contentContainerStyle={styles.poiNavContent}
      >
        {VISIBLE_POIS.map((poi) => {
          const isActive = activePois.has(poi);
          const poiFavorite = buildPoiFilterFavorite(poi);
          const isPoiSaved = isFavorite(poiFavorite.id);
          return (
            <View
              key={poi}
              style={[styles.poiChipGroup, isActive && styles.poiChipGroupActive]}
            >
              <Pressable
                testID={`poi-${poi}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isActive }}
                style={styles.poiItem}
                onPress={() => togglePoi(poi)}
              >
                <View style={[styles.checkbox, isActive && styles.checkboxActive]}>
                  {isActive && <Text style={styles.checkboxMark}>✓</Text>}
                </View>
                <Text style={[styles.poiLabel, isActive && styles.poiLabelActive]}>
                  {`${poi} (${POI_COUNTS[poi]})`}
                </Text>
              </Pressable>
              <Pressable
                testID={`favorite-poi-${poi}`}
                accessibilityRole="button"
                accessibilityState={{ selected: isPoiSaved }}
                accessibilityLabel={
                  isPoiSaved
                    ? `Remove ${poi} from favorites`
                    : `Save ${poi} to favorites`
                }
                hitSlop={6}
                style={styles.poiFavoriteButton}
                onPress={() => toggleFavorite(poiFavorite)}
              >
                <Text
                  style={[styles.poiFavoriteStar, isPoiSaved && styles.starActive]}
                >
                  {isPoiSaved ? "★" : "☆"}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.mapContainer} testID="map-container">
        <ZoomableMap
          source={CAMPUS_MAP_IMAGE}
          imageWidth={CAMPUS_MAP_WIDTH}
          imageHeight={CAMPUS_MAP_HEIGHT}
          focus={focus}
          focusY={0.45}
          minFocusScale={SELECT_ZOOM}
          controlsTop={84}
          testID="campus-map"
          imageTestID="campus-map-image"
          accessibilityLabel="Campus map"
          extraControls={
            <Pressable
              testID="center-map-button"
              accessibilityRole="button"
              accessibilityLabel="Re-center the map"
              style={({ pressed }) => [
                styles.centerMapButton,
                pressed && styles.centerMapButtonPressed,
              ]}
              onPress={() => {
                setSelected("Hiemenga Hall");
                focusOn("Hiemenga Hall", START_ZOOM);
              }}
            >
              <Text style={styles.centerMapButtonText}>⌖ Re-center</Text>
            </Pressable>
          }
        >
          {LOCATIONS.map((loc) => {
            const isSelected = loc.name === selected;
            return (
              <MapMarker
                key={loc.name}
                x={parseFloat(loc.left) / 100}
                y={parseFloat(loc.top) / 100}
                zIndex={isSelected ? 8 : 4}
              >
                <Pressable
                  testID={`pin-${loc.name}`}
                  accessibilityRole="button"
                  accessibilityLabel={loc.name}
                  hitSlop={8}
                  style={styles.pinWrapper}
                  onPress={() => {
                    if (isSelected && CAMPUS_TO_MANIFEST_BUILDINGS[loc.name]) {
                      openFloorPlan(loc.name);
                    } else {
                      selectLocation(loc.name);
                    }
                  }}
                >
                  <View style={[styles.pin, isSelected && styles.pinActive]} />
                  {!isSelected && <PinName name={loc.name} />}
                  {isSelected && <SelectedPinLabel name={loc.name} />}
                </Pressable>
              </MapMarker>
            );
          })}
        </ZoomableMap>

        {/* Full-screen tap target that closes the search when the user
            taps outside of it. */}
        {open && <Pressable style={styles.backdrop} onPress={closeSearch} />}

        {/* Building search. Closed, it shows the selected building; open, it
            filters buildings as you type. */}
        <View style={styles.dropdownWrap}>
          {open ? (
            <Animated.View
              entering={FadeIn.duration(140)}
              style={styles.searchPanel}
              testID="location-dropdown-list"
            >
              <View style={styles.searchRow}>
                <Text style={styles.searchIcon}>⌕</Text>
                <TextInput
                  ref={searchInputRef}
                  testID="location-search-input"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search buildings"
                  placeholderTextColor="#98A2B3"
                  autoFocus
                  autoCorrect={false}
                  returnKeyType="search"
                  style={styles.searchInput}
                  onSubmitEditing={() => {
                    const first = searchResults[0];
                    if (first) {
                      selectLocation(first.name);
                      closeSearch();
                    }
                  }}
                />
                <Pressable
                  testID="location-search-close"
                  accessibilityRole="button"
                  accessibilityLabel="Close search"
                  hitSlop={8}
                  onPress={closeSearch}
                >
                  <Text style={styles.searchClose}>✕</Text>
                </Pressable>
              </View>
              <ScrollView
                style={styles.searchResults}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
              >
                {searchResults.map((loc) => (
                  <Pressable
                    key={loc.name}
                    testID={`location-option-${loc.name}`}
                    style={({ pressed }) => [
                      styles.dropdownItem,
                      pressed && styles.dropdownItemPressed,
                    ]}
                    onPress={() => {
                      selectLocation(loc.name);
                      closeSearch();
                    }}
                  >
                    <Text
                      style={[
                        styles.dropdownItemText,
                        loc.name === selected && styles.dropdownItemTextActive,
                      ]}
                    >
                      {loc.name}
                    </Text>
                  </Pressable>
                ))}
                {searchResults.length === 0 && (
                  <Text style={styles.noResults} testID="location-search-empty">
                    No buildings match “{query.trim()}”
                  </Text>
                )}
              </ScrollView>
            </Animated.View>
          ) : (
            <Pressable
              testID="location-dropdown-trigger"
              accessibilityRole="search"
              accessibilityLabel={`Search buildings. Selected: ${selected}`}
              style={styles.dropdownTrigger}
              onPress={() => setOpen(true)}
            >
              <Text style={styles.searchIcon}>⌕</Text>
              <Text style={styles.dropdownTriggerText} numberOfLines={1}>
                {selected}
              </Text>
              <Text style={styles.dropdownChevron}>Search</Text>
            </Pressable>
          )}
        </View>

        {/* Selected building card. The large previous/next controls make pins
            optional, especially on smaller phone screens. */}
        {activeLocation && (
          <Animated.View
            key={activeLocation.name}
            entering={FadeInDown.duration(220)}
            style={styles.resultCard}
            testID="result-card"
          >
            <View style={styles.resultCardTop}>
              <View style={styles.resultCardTextWrap}>
                <Text style={styles.resultEyebrow}>SELECTED LOCATION</Text>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {activeLocation.name}
                </Text>
                {floorPlanPoiText ? (
                  <Text style={styles.resultPoiLine} testID="floor-plan-poi-summary">
                    {floorPlanPoiText}
                  </Text>
                ) : (
                  <Text style={styles.resultSubtitle}>{buildingSubtitle}</Text>
                )}
              </View>
              <View style={styles.resultCardActions}>
                {(() => {
                  const buildingFav = buildBuildingFavorite(
                    activeLocation.name,
                    CAMPUS_TO_MANIFEST_BUILDINGS[activeLocation.name],
                  );
                  const saved = isFavorite(buildingFav.id);
                  return (
                    <Pressable
                      testID="favorite-building-button"
                      accessibilityRole="button"
                      accessibilityState={{ selected: saved }}
                      accessibilityLabel={
                        saved
                          ? `Remove ${activeLocation.name} from favorites`
                          : `Save ${activeLocation.name} to favorites`
                      }
                      hitSlop={6}
                      style={({ pressed }) => [
                        styles.favoriteBuildingButton,
                        saved && styles.favoriteBuildingButtonSaved,
                        pressed && styles.enterBuildingButtonPressed,
                      ]}
                      onPress={() => toggleFavorite(buildingFav)}
                    >
                      <Text
                        style={[styles.favoriteBuildingStar, saved && styles.starActive]}
                      >
                        {saved ? "★" : "☆"}
                      </Text>
                    </Pressable>
                  );
                })()}
                {CAMPUS_TO_MANIFEST_BUILDINGS[activeLocation.name] && (
                  <Pressable
                    testID="enter-building-button"
                    accessibilityRole="button"
                    accessibilityLabel={`View ${activeLocation.name} Floor Plan`}
                    style={({ pressed }) => [
                      styles.enterBuildingButton,
                      pressed && styles.enterBuildingButtonPressed,
                    ]}
                    onPress={() => openFloorPlan(activeLocation.name)}
                  >
                    <Text style={styles.enterBuildingButtonText}>View Floor Plan ›</Text>
                  </Pressable>
                )}
              </View>
            </View>

            <View style={styles.locationNavigation} testID="location-navigation">
              <View style={styles.locationPositionWrap}>
                <Text style={styles.locationPositionLabel}>CAMPUS LOCATIONS</Text>
                <Text style={styles.locationPositionValue} testID="location-position">
                  {String(selectedLocationIndex + 1).padStart(2, "0")} / {String(SORTED_LOCATIONS.length).padStart(2, "0")}
                </Text>
              </View>
              <View style={styles.locationNavigationButtons}>
                <Pressable
                  testID="previous-location-button"
                  accessibilityRole="button"
                  accessibilityLabel="Previous building"
                  accessibilityHint="Selects the previous campus location and moves the map to it."
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.locationNavigationButton,
                    pressed && styles.locationNavigationButtonPressed,
                  ]}
                  onPress={() => navigateLocation(-1)}
                >
                  <Text style={styles.locationNavigationButtonText}>‹</Text>
                </Pressable>
                <Pressable
                  testID="next-location-button"
                  accessibilityRole="button"
                  accessibilityLabel="Next building"
                  accessibilityHint="Selects the next campus location and moves the map to it."
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.locationNavigationButton,
                    pressed && styles.locationNavigationButtonPressed,
                  ]}
                  onPress={() => navigateLocation(1)}
                >
                  <Text style={styles.locationNavigationButtonText}>›</Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
        )}

        {toast && (
          <Animated.View
            entering={FadeInDown.duration(200)}
            exiting={FadeOut.duration(200)}
            style={styles.toast}
            testID="auth-toast"
            accessibilityLiveRegion="polite"
          >
            <Text style={styles.toastText}>{toast}</Text>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CARD_BG,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
    paddingBottom: 12,
    paddingHorizontal: 16,
    backgroundColor: CARD_BG,
    borderBottomWidth: 2,
    borderBottomColor: CALVIN_COLORS.gold,
    gap: 8,
  },
  headerBrand: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  headerBrandText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  headerEyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 8,
    letterSpacing: 1.15,
    color: CALVIN_COLORS.goldDark,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  headerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    color: ACCENT,
    flexShrink: 1,
  },
  poiNav: {
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: CARD_BG,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  poiNavContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    alignItems: "center",
  },
  poiChipGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 5,
    backgroundColor: "#FFFFFF",
  },
  poiChipGroupActive: {
    borderColor: CALVIN_COLORS.gold,
    backgroundColor: CALVIN_COLORS.goldLight,
  },
  poiItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  poiFavoriteButton: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  poiFavoriteStar: {
    fontSize: 13,
    color: SUBTLE,
  },
  starActive: {
    color: CALVIN_COLORS.goldDark,
  },
  checkbox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: "#C4CBD6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
    flexShrink: 0,
  },
  checkboxActive: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  checkboxMark: {
    color: "#FFFFFF",
    fontSize: 9,
    lineHeight: 10,
    fontFamily: "Inter_700Bold",
  },
  poiLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 13.5,
    lineHeight: 16,
    color: INK,
  },
  poiLabelActive: {
    color: CALVIN_COLORS.maroonDark,
    fontFamily: "Inter_600SemiBold",
  },
  mapContainer: {
    flex: 1,
    backgroundColor: CALVIN_COLORS.mapBackground,
    overflow: "hidden",
    position: "relative",
  },
  centerMapButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  centerMapButtonPressed: {
    backgroundColor: "#F1F5F9",
  },
  centerMapButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: ACCENT,
  },
  pinWrapper: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: CALVIN_COLORS.pinInactive,
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pinActive: {
    width: 25,
    height: 25,
    borderRadius: 13,
    backgroundColor: ACCENT,
    borderWidth: 3,
    borderColor: CALVIN_COLORS.gold,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  pinName: {
    position: "absolute",
    top: 30,
    width: 96,
    alignItems: "center",
  },
  pinNameText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    lineHeight: 12,
    color: INK,
    textAlign: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: "hidden",
  },
  pinLabelBadge: {
    position: "absolute",
    bottom: 38,
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.gold,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
  },
  pinLabelText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    alignSelf: "flex-start",
    flexShrink: 0,
  },

  // Building search
  dropdownWrap: {
    position: "absolute",
    top: 16,
    left: 16,
    right: 16,
    zIndex: 10,
  },
  dropdownTrigger: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 8,
    shadowColor: "#0F1B2E",
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  dropdownTriggerText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    color: INK,
    flex: 1,
  },
  dropdownChevron: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12.5,
    color: ACCENT,
  },
  searchPanel: {
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: "#0F1B2E",
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  searchIcon: {
    fontSize: 18,
    color: SUBTLE,
  },
  searchInput: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    color: INK,
    paddingVertical: 10,
    // @ts-ignore - web only: hide the browser focus ring inside the panel
    outlineStyle: "none",
  },
  searchClose: {
    fontSize: 15,
    color: SUBTLE,
    paddingHorizontal: 4,
  },
  searchResults: {
    maxHeight: 300,
  },
  noResults: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: SUBTLE,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  dropdownItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  dropdownItemPressed: {
    backgroundColor: "#F1F4F9",
  },
  dropdownItemText: {
    fontFamily: "Inter_500Medium",
    fontSize: 14.5,
    color: INK,
  },
  dropdownItemTextActive: {
    fontFamily: "Inter_600SemiBold",
    color: ACCENT,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 9,
    backgroundColor: "rgba(15, 23, 42, 0.12)",
  },

  // Result card and accessible location carousel controls.
  resultCard: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 18,
    backgroundColor: CARD_BG,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
    borderTopWidth: 3,
    borderTopColor: ACCENT,
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 14,
    flexDirection: "column",
    gap: 11,
    shadowColor: ACCENT,
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
    zIndex: 7,
  },
  resultCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  resultCardTextWrap: {
    flex: 1,
    minWidth: 0,
    marginRight: 2,
  },
  resultEyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 8,
    letterSpacing: 1.05,
    color: CALVIN_COLORS.goldDark,
    marginBottom: 3,
  },
  resultTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: ACCENT,
  },
  resultSubtitle: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: SUBTLE,
    marginTop: 2,
  },
  resultPoiLine: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: CALVIN_COLORS.maroonDark,
    marginTop: 3,
  },
  resultCardActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  locationNavigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingTop: 9,
  },
  locationPositionWrap: {
    gap: 1,
  },
  locationPositionLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 8,
    letterSpacing: 1,
    color: SUBTLE,
  },
  locationPositionValue: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: ACCENT,
  },
  locationNavigationButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  locationNavigationButton: {
    width: 50,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
    backgroundColor: CALVIN_COLORS.maroonLight,
    alignItems: "center",
    justifyContent: "center",
  },
  locationNavigationButtonPressed: {
    backgroundColor: CALVIN_COLORS.goldLight,
    borderColor: CALVIN_COLORS.gold,
  },
  locationNavigationButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 30,
    lineHeight: 34,
    color: ACCENT,
    marginTop: -2,
  },
  favoriteBuildingButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  favoriteBuildingButtonSaved: {
    borderColor: CALVIN_COLORS.gold,
    backgroundColor: CALVIN_COLORS.goldLight,
  },
  favoriteBuildingStar: {
    fontSize: 18,
    color: SUBTLE,
  },
  enterBuildingButton: {
    backgroundColor: ACCENT,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  enterBuildingButtonPressed: {
    opacity: 0.85,
  },
  enterBuildingButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: "#FFFFFF",
  },
  toast: {
    position: "absolute",
    top: 76,
    alignSelf: "center",
    backgroundColor: INK,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    zIndex: 12,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  toastText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: "#FFFFFF",
  },
});
