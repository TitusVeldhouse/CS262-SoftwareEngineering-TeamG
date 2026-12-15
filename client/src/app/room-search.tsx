import { useEffect, useMemo, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Stack, useRouter, useLocalSearchParams } from "expo-router";
import { useFonts } from "expo-font";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import FloorMapViewer, {
  type RoomHighlight,
} from "../components/FloorMapViewer";
import {
  BUILDINGS,
  type CampusBuilding,
  type FloorPlan,
} from "../data/room-search-data";
import { getAllRooms, getRoomsOnFloor } from "../data/campus-layout";
import { CAMPUS_TO_MANIFEST_BUILDINGS } from "../data/campus-places";
import { searchBuildings } from "../data/building-search";
import {
  getPoiColors,
  getPoisInBuilding,
  getPoisOnFloor,
  parsePoiType,
  type PoiType,
} from "../data/points-of-interest";
import { FavoritesToggleButton } from "../components/FavoritesDrawer";
import { UserAvatarButton } from "../components/UserAvatarButton";
import { useFavorites } from "../data/favorites-context";
import {
  buildFloorFavorite,
  buildRoomFavorite,
} from "../data/favorites";
import { getBuildings, searchPlaces } from "../services/api";
import { CALVIN_COLORS } from "../theme/colors";

const CALVIN_FINDER_MARK = require("../../assets/images/calvin-finder-mark.png");

const ACCENT = CALVIN_COLORS.maroon;
const INK = CALVIN_COLORS.ink;
const SUBTLE = CALVIN_COLORS.subtle;
const BG = CALVIN_COLORS.surface;
const BORDER = CALVIN_COLORS.border;
const GOLD = CALVIN_COLORS.goldDark;
const GOLD_BG = CALVIN_COLORS.goldLight;
const ACADEMIC_BUILDINGS = new Set([
  "Covenant Fine Arts Center",
  "Devries Hall",
  "Devos Communication Center",
  "Engineering Building",
  "Hekman Library",
  "Hiemenga Hall",
  "North Hall",
  "School of Business",
  "Science Building",
  "Spoelhof University Center",
]);

const byName = (first: CampusBuilding, second: CampusBuilding) =>
  first.name.localeCompare(second.name);

const MANIFEST_TO_CAMPUS = new Map<string, string>(
  Object.entries(CAMPUS_TO_MANIFEST_BUILDINGS).map(([campus, manifest]) => [
    manifest,
    campus,
  ]),
);
const BUILDING_SEARCH_NAMES = [...BUILDINGS].sort(byName);
const BUILDING_SEARCH_ALIASES: Record<string, string> =
  Object.fromEntries(MANIFEST_TO_CAMPUS);

const POI_TYPE_NAMES: Record<PoiType, string> = {
  restroom: "Restrooms",
  printer: "Printers",
  water_fountain: "Water fountains",
  vending: "Vending machines",
};

function resolveBuildingAndFloor(
  buildingParam?: string,
  floorParam?: string,
  poiType?: PoiType | null,
): { building: CampusBuilding | null; floor: FloorPlan | null } {
  if (!buildingParam) {
    return { building: null, floor: null };
  }
  const building =
    BUILDINGS.find(
      (b) => b.name.toLowerCase() === buildingParam.toLowerCase(),
    ) ?? null;
  if (!building) {
    return { building: null, floor: null };
  }
  const floor =
    (floorParam
      ? building.floors.find(
          (f) =>
            f.label.toLowerCase() === floorParam.toLowerCase() ||
            f.label.toLowerCase().includes(floorParam.toLowerCase()),
        )
      : null) ??
    // Opening for a POI (e.g. restrooms)? Start on the first floor that has one.
    (poiType
      ? building.floors.find(
          (f) => getPoisOnFloor(building.name, f.label, poiType).length > 0,
        )
      : null) ??
    building.floors[0] ??
    null;
  return { building, floor };
}

/**
 * Extracts building names from the API's building, room, and point-of-interest
 * search results. The local catalog is still used for floor-plan assets.
 */
function extractApiBuildingNames(
  payload: unknown,
  buildingNamesById: Record<string, string>,
): string[] {
  const names = new Set<string>();
  const visited = new Set<object>();

  const addName = (candidate: unknown) => {
    if (typeof candidate === "string" && candidate.trim()) {
      names.add(candidate.trim());
      return;
    }

    if (candidate && typeof candidate === "object") {
      const record = candidate as Record<string, unknown>;
      if (typeof record.name === "string" && record.name.trim()) {
        names.add(record.name.trim());
      }
    }
  };

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (!value || typeof value !== "object") {
      return;
    }

    if (visited.has(value)) {
      return;
    }
    visited.add(value);

    const record = value as Record<string, unknown>;
    const resultType = [
      record.type,
      record.category,
      record.kind,
      record.entityType,
    ].find((item): item is string => typeof item === "string");

    if (resultType?.toLowerCase().includes("building")) {
      addName(record.name);
    }

    addName(record.buildingName);
    addName(record.building_name);
    addName(record.building);

    const buildingId = record.buildingId ?? record.building_id;
    if (
      (typeof buildingId === "string" || typeof buildingId === "number") &&
      buildingNamesById[String(buildingId)]
    ) {
      names.add(buildingNamesById[String(buildingId)]);
    }

    // Support common API response envelopes without depending on one shape.
    visit(record.results);
    visit(record.data);
    visit(record.items);
    visit(record.matches);
    visit(record.result);
  };

  visit(payload);
  return Array.from(names);
}

export default function RoomSearch() {
  const router = useRouter();
  const compactHeader = useWindowDimensions().width < 480;
  const params = useLocalSearchParams<{
    building?: string;
    floor?: string;
    roomId?: string;
    poi?: string;
  }>();
  const { isFavorite, toggleFavorite } = useFavorites();

  const initialPoiType = parsePoiType(params.poi);
  const initial = resolveBuildingAndFloor(
    params.building,
    params.floor,
    initialPoiType,
  );
  const routeParamKey = `${params.building ?? ""}|${params.floor ?? ""}|${params.roomId ?? ""}|${params.poi ?? ""}`;
  // Which kind of point of interest to highlight on the plan, if any.
  const [poiType, setPoiType] = useState<PoiType | null>(initialPoiType);
  const [prevRouteParamKey, setPrevRouteParamKey] = useState(routeParamKey);

  const [query, setQuery] = useState(
    initial.building ? initial.building.name : "",
  );
  const [selectedBuilding, setSelectedBuilding] =
    useState<CampusBuilding | null>(initial.building);
  const [selectedFloor, setSelectedFloor] = useState<FloorPlan | null>(
    initial.floor,
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(
    params.roomId ?? null,
  );
  // Incrementing this key lets the map refocus even when the same room is reselected.
  const [roomFocusKey, setRoomFocusKey] = useState(0);
  const [showResults, setShowResults] = useState(!initial.building);
  const [apiBuildingNames, setApiBuildingNames] = useState<string[]>([]);
  const [apiBuildingNamesById, setApiBuildingNamesById] = useState<
    Record<string, string>
  >({});
  const [apiSearchLoading, setApiSearchLoading] = useState(false);
  // Message shown when server search fails (it names the server address).
  const [apiSearchError, setApiSearchError] = useState<string | null>(null);
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (routeParamKey !== prevRouteParamKey) {
    setPrevRouteParamKey(routeParamKey);
    const nextPoiType = parsePoiType(params.poi);
    setPoiType(nextPoiType);
    if (params.building) {
      const resolved = resolveBuildingAndFloor(
        params.building,
        params.floor,
        nextPoiType,
      );
      if (resolved.building) {
        setSelectedBuilding(resolved.building);
        setSelectedFloor(resolved.floor);
        setSelectedRoomId(params.roomId ?? null);
        if (params.roomId) {
          setRoomFocusKey((previous) => previous + 1);
        }
        setQuery(resolved.building.name);
        setShowResults(false);
      }
    }
  }

  const normalizedQuery = query.trim().toLocaleLowerCase();

  // Load server building IDs once so room/POI search results can be associated
  // with the correct local building and its locally bundled floor plans.
  useEffect(() => {
    let cancelled = false;

    getBuildings()
      .then((buildings) => {
        if (cancelled) return;

        const namesById: Record<string, string> = {};
        for (const building of buildings) {
          namesById[String(building.id)] = building.name;
        }
        setApiBuildingNamesById(namesById);
      })
      .catch(() => {
        // Keep the local building catalog usable when the server is offline.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Search the API as the user types. API matches are shown first, while the
  // complete local catalog remains available as a fallback.
  useEffect(() => {
    if (normalizedQuery.length < 2 || selectedBuilding) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setApiBuildingNames([]);
      setApiSearchLoading(false);
      setApiSearchError(null);
      return;
    }

    let cancelled = false;
    setApiSearchLoading(true);
    setApiSearchError(null);

    searchPlaces(normalizedQuery)
      .then((results) => {
        if (cancelled) return;
        setApiBuildingNames(
          extractApiBuildingNames(results, apiBuildingNamesById),
        );
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setApiBuildingNames([]);
        setApiSearchError(
          error instanceof Error ? error.message : "Server search failed.",
        );
      })
      .finally(() => {
        if (!cancelled) {
          setApiSearchLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedQuery, selectedBuilding, apiBuildingNamesById]);

  const localMatchingBuildings = searchBuildings(
    BUILDING_SEARCH_NAMES,
    normalizedQuery,
    BUILDING_SEARCH_ALIASES,
  );

  const apiMatchingBuildings = apiBuildingNames
    .map((name) =>
      BUILDINGS.find(
        (building) => building.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
      ),
    )
    .filter((building): building is CampusBuilding => building !== undefined);

  const matchingBuildings = Array.from(
    new Map(
      [...apiMatchingBuildings, ...localMatchingBuildings].map((building) => [
        building.name,
        building,
      ]),
    ).values(),
  );

  const academicBuildings = matchingBuildings
    .filter((building) => ACADEMIC_BUILDINGS.has(building.name));
  // Keep other campus structures available without mixing them into the
  // shorter academic-building list.
  const otherBuildings = matchingBuildings
    .filter((building) => !ACADEMIC_BUILDINGS.has(building.name));

  const availableBuildings = new Set(BUILDINGS.map((b) => b.name));
  const roomSearchCandidates = normalizedQuery
    ? getAllRooms()
        .filter((room) => availableBuildings.has(room.building))
        .map((room) => ({ name: room.id, room }))
    : [];
  const roomSearchAliases: Record<string, string> = {};
  for (const candidate of roomSearchCandidates) {
    roomSearchAliases[candidate.name] = [
      candidate.room.roomNumber,
      candidate.room.name ?? "",
      candidate.room.building,
      candidate.room.floor,
      ...(candidate.room.aliases ?? []),
    ].join(" ");
  }
  const matchingRooms = searchBuildings(
    roomSearchCandidates,
    normalizedQuery,
    roomSearchAliases,
  )
    .slice(0, 8)
    .map((candidate) => candidate.room);

  const selectBuilding = (building: CampusBuilding) => {
    setSelectedBuilding(building);
    // Floors are sorted numerically in the catalog, so the first is the lowest available.
    setSelectedFloor(building.floors[0] ?? null);
    setSelectedRoomId(null);
    setQuery(building.name);
    setShowResults(false);
  };

  const returnToPreviousScreen = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (selectedBuilding) {
      router.replace({
        pathname: "/",
        params: { building: selectedBuilding.name },
      });
    } else {
      router.replace("/");
    }
  };

  const selectRoomResult = (
    buildingName: string,
    floorLabel: string,
    roomId: string,
  ) => {
    const resolved = resolveBuildingAndFloor(buildingName, floorLabel);
    if (!resolved.building) return;
    setSelectedBuilding(resolved.building);
    setSelectedFloor(resolved.floor);
    setSelectedRoomId(roomId);
    setRoomFocusKey((previous) => previous + 1);
    setQuery(resolved.building.name);
    setShowResults(false);
  };

  const renderBuilding = (building: CampusBuilding) => (
    <Pressable
      key={building.name}
      testID={`building-option-${building.name}`}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.buildingOption,
        pressed && styles.optionPressed,
      ]}
      onPress={() => selectBuilding(building)}
    >
      <Text style={styles.buildingName}>{building.name}</Text>
      <Text style={styles.floorCount}>
        {building.floors.length} {building.floors.length === 1 ? "floor" : "floors"}
      </Text>
    </Pressable>
  );

  const roomsOnFloor = useMemo(
    () =>
      selectedBuilding && selectedFloor
        ? getRoomsOnFloor(selectedBuilding.name, selectedFloor.label)
        : [],
    [selectedBuilding, selectedFloor],
  );

  const selectedRoom = useMemo(
    () => roomsOnFloor.find((room) => room.id === selectedRoomId) ?? null,
    [roomsOnFloor, selectedRoomId],
  );

  const poisOnFloor = useMemo(
    () =>
      poiType && selectedBuilding && selectedFloor
        ? getPoisOnFloor(selectedBuilding.name, selectedFloor.label, poiType)
        : [],
    [poiType, selectedBuilding, selectedFloor],
  );

  // Other floors of this building that have the chosen POI type.
  const otherPoiFloors = useMemo(() => {
    if (!poiType || !selectedBuilding) return [];
    const labels = new Set(
      getPoisInBuilding(selectedBuilding.name, poiType).map((p) => p.floor),
    );
    return selectedBuilding.floors.filter(
      (f) => labels.has(f.label) && f.label !== selectedFloor?.label,
    );
  }, [poiType, selectedBuilding, selectedFloor]);

  // POIs retain their mapped outlines. Selected rooms use a dedicated
  // center marker in FloorMapViewer rather than an invented square boundary.
  const mapHighlights = useMemo<RoomHighlight[]>(
    () =>
      poisOnFloor.map((poi) => ({
        id: poi.id,
        points: poi.outline,
        ...getPoiColors(poi),
      })),
    [poisOnFloor],
  );



  const floorFavorite =
    selectedBuilding && selectedFloor
      ? buildFloorFavorite(
          selectedBuilding.name,
          selectedFloor.label,
          MANIFEST_TO_CAMPUS.get(selectedBuilding.name),
        )
      : null;
  const isFloorSaved = floorFavorite ? isFavorite(floorFavorite.id) : false;

  if (!fontsLoaded) {
    return <View style={styles.container} testID="room-search-loading" />;
  }

  return (
    <Animated.View
      // Web has no stack slide animation, so fade the screen in instead.
      entering={Platform.OS === "web" ? FadeIn.duration(200) : undefined}
      style={styles.container}
      testID="room-search-screen"
    >
      <Stack.Screen
        options={{
          headerShown: false,
          // A stack pop reverses this so the floor plan slides right on return.
          animation: "slide_from_right",
        }}
      />

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            testID="room-search-back-button"
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backButton}
            onPress={returnToPreviousScreen}
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
          <Image
            source={CALVIN_FINDER_MARK}
            style={{ width: 34, height: 34 }}
            resizeMode="contain"
            accessibilityLabel="Calvin Finder logo"
          />
          <View style={styles.headerTitleGroup}>
            <Text style={styles.headerTitle}>Room Search</Text>
            <Text style={styles.headerEyebrow}>CAMPUS DIRECTORY</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <FavoritesToggleButton compact={compactHeader} />
          <UserAvatarButton compact={compactHeader} />
        </View>
      </View>

      <View
        style={[
          styles.searchArea,
          !selectedBuilding && styles.searchAreaExpanded,
        ]}
      >
        <Text style={styles.searchEyebrow}>FIND A BUILDING OR ROOM</Text>
        <TextInput
          testID="building-search-input"
          accessibilityLabel="Search campus buildings and rooms"
          style={styles.searchInput}
          value={query}
          onChangeText={(value) => {
            // Editing the search invalidates the previous building/floor
            // choice; only an explicit result selection opens a plan again.
            setQuery(value);
            setSelectedBuilding(null);
            setSelectedFloor(null);
            setSelectedRoomId(null);
            setShowResults(true);
          }}
          onFocus={() => setShowResults(true)}
          placeholder="Search buildings or rooms"
          placeholderTextColor={SUBTLE}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="words"
        />

        {showResults && apiSearchLoading && normalizedQuery.length >= 2 && (
          <Text style={styles.apiSearchStatus} testID="api-search-loading">
            Searching campus data...
          </Text>
        )}

        {showResults && apiSearchError && normalizedQuery.length >= 2 && (
          <Text style={styles.apiSearchStatus} testID="api-search-fallback">
            {apiSearchError} Showing the local campus catalog.
          </Text>
        )}

        {showResults &&
          (matchingBuildings.length > 0 || matchingRooms.length > 0) && (
            <ScrollView
              style={[
                styles.buildingResults,
                !selectedBuilding && styles.buildingResultsExpanded,
              ]}
              keyboardShouldPersistTaps="handled"
              testID="building-results"
            >
              {academicBuildings.length > 0 && (
                <View>
                  <Text style={styles.buildingSectionTitle}>
                    Academic buildings
                  </Text>
                  {academicBuildings.map(renderBuilding)}
                </View>
              )}
              {otherBuildings.length > 0 && (
                <View>
                  <Text style={styles.buildingSectionTitle}>
                    Other campus buildings
                  </Text>
                  {otherBuildings.map(renderBuilding)}
                </View>
              )}
              {matchingRooms.length > 0 && (
                <View>
                  <Text style={styles.buildingSectionTitle}>
                    Rooms &amp; Points of Interest
                  </Text>
                  {matchingRooms.map((room) => (
                    <Pressable
                      key={room.id}
                      testID={`room-option-${room.id}`}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.buildingOption,
                        pressed && styles.optionPressed,
                      ]}
                      onPress={() =>
                        selectRoomResult(room.building, room.floor, room.id)
                      }
                    >
                      <View style={styles.roomOptionTextWrap}>
                        <Text style={styles.buildingName}>
                          {room.name ?? `Room ${room.roomNumber}`}
                        </Text>
                        <Text style={styles.roomOptionSub}>
                          {room.building} · {room.floor} ({room.roomNumber})
                        </Text>
                      </View>
                      <Text style={styles.floorCount}>{room.roomNumber}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </ScrollView>
          )}

        {showResults &&
          matchingBuildings.length === 0 &&
          matchingRooms.length === 0 &&
          query.trim() !== "" && (
            <Text style={styles.noResults} testID="no-building-results">
              No buildings or rooms found.
            </Text>
          )}
      </View>

      {selectedBuilding && selectedFloor ? (
        <>
          <View style={styles.floorPicker}>
            <View testID="building-header-row" style={styles.buildingHeaderRow}>
              <Text
                testID="selected-building-title"
                style={styles.selectedBuilding}
              >
                {selectedBuilding.name}
              </Text>
              <View style={styles.headerActionGroup}>
                {floorFavorite && (
                  <Pressable
                    testID="favorite-floor-button"
                    accessibilityRole="button"
                    accessibilityState={{ selected: isFloorSaved }}
                    accessibilityLabel={
                      isFloorSaved
                        ? `Remove ${selectedBuilding.name} ${selectedFloor.label} from favorites`
                        : `Save ${selectedBuilding.name} ${selectedFloor.label} to favorites`
                    }
                    style={({ pressed }) => [
                      styles.favoriteFloorButton,
                      isFloorSaved && styles.favoriteChipSaved,
                      pressed && styles.optionPressed,
                    ]}
                    onPress={() => toggleFavorite(floorFavorite)}
                  >
                    <Text
                      style={[
                        styles.favoriteButtonStar,
                        isFloorSaved && styles.favoriteButtonStarSaved,
                      ]}
                    >
                      {isFloorSaved ? "★ Saved" : "☆ Save Floor"}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  testID="exit-to-campus-button"
                  accessibilityRole="button"
                  accessibilityLabel="Exit to Campus Map"
                  style={({ pressed }) => [
                    styles.exitToCampusButton,
                    pressed && styles.exitToCampusButtonPressed,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: "/",
                      params: { building: selectedBuilding.name },
                    })
                  }
                >
                  <Text style={styles.exitToCampusButtonIcon}>↗</Text>
                  <Text style={styles.exitToCampusButtonText}>
                    Exit to Campus Map
                  </Text>
                </Pressable>
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.floorOptions}
            >
              {selectedBuilding.floors.map((floor) => {
                const isSelected = floor.label === selectedFloor.label;
                return (
                  <Pressable
                    key={floor.label}
                    testID={`floor-option-${floor.label}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    style={[
                      styles.floorOption,
                      isSelected && styles.floorOptionActive,
                    ]}
                    onPress={() => {
                      setSelectedFloor(floor);
                      setSelectedRoomId(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.floorOptionText,
                        isSelected && styles.floorOptionTextActive,
                      ]}
                    >
                      {floor.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {roomsOnFloor.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.floorRoomsStrip}
                testID="floor-rooms-strip"
              >
                {roomsOnFloor.map((room) => {
                  const isRoomSelected = room.id === selectedRoomId;
                  const roomFav = buildRoomFavorite(
                    room,
                    selectedBuilding.name,
                    selectedFloor.label,
                    MANIFEST_TO_CAMPUS.get(selectedBuilding.name),
                  );
                  const isRoomSaved = isFavorite(roomFav.id);
                  return (
                    <View
                      key={room.id}
                      style={[
                        styles.roomChipGroup,
                        isRoomSelected && styles.roomChipGroupActive,
                      ]}
                    >
                      <Pressable
                        testID={`floor-room-chip-${room.id}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isRoomSelected }}
                        style={styles.roomChipMain}
                        onPress={() => {
                          if (isRoomSelected) {
                            setSelectedRoomId(null);
                          } else {
                            setSelectedRoomId(room.id);
                            setRoomFocusKey((previous) => previous + 1);
                          }
                        }}
                      >
                        <Text
                          style={[
                            styles.roomChipText,
                            isRoomSelected && styles.roomChipTextActive,
                          ]}
                        >
                          {room.roomNumber} · {room.name ?? "Room"}
                        </Text>
                      </Pressable>
                      <Pressable
                        testID={`favorite-room-${room.id}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isRoomSaved }}
                        accessibilityLabel={
                          isRoomSaved
                            ? `Remove ${room.name ?? room.roomNumber} from favorites`
                            : `Save ${room.name ?? room.roomNumber} to favorites`
                        }
                        style={styles.roomChipStarButton}
                        onPress={() => toggleFavorite(roomFav)}
                      >
                        <Text
                          style={[
                            styles.roomChipStar,
                            isRoomSelected && styles.roomChipTextActive,
                            isRoomSaved && styles.favoriteButtonStarSaved,
                          ]}
                        >
                          {isRoomSaved ? "★" : "☆"}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {poiType && (
            <View style={styles.poiBanner} testID="poi-banner">
              <View style={styles.poiBannerHeader}>
                <Text style={styles.poiBannerTitle}>
                  {poisOnFloor.length > 0
                    ? `${POI_TYPE_NAMES[poiType]} on ${selectedFloor.label}`
                    : `No ${POI_TYPE_NAMES[poiType].toLowerCase()} mapped on ${selectedFloor.label} yet`}
                </Text>
                <Pressable
                  testID="poi-banner-close"
                  accessibilityRole="button"
                  accessibilityLabel={`Hide ${POI_TYPE_NAMES[poiType].toLowerCase()}`}
                  hitSlop={10}
                  onPress={() => setPoiType(null)}
                >
                  <Text style={styles.poiBannerClose}>×</Text>
                </Pressable>
              </View>
              {poisOnFloor.length > 0 && (
                <View style={styles.poiLegend}>
                  {poisOnFloor.map((poi) => (
                    <View key={poi.id} style={styles.poiLegendItem}>
                      <View
                        style={[
                          styles.poiSwatch,
                          {
                            backgroundColor: getPoiColors(poi).fill,
                            borderColor: getPoiColors(poi).stroke,
                          },
                        ]}
                      />
                      <Text style={styles.poiLegendText}>{poi.label}</Text>
                    </View>
                  ))}
                </View>
              )}
              {otherPoiFloors.length > 0 && (
                <View style={styles.poiLegend}>
                  <Text style={styles.poiLegendText}>
                    {poisOnFloor.length > 0 ? "Also on:" : "Try:"}
                  </Text>
                  {otherPoiFloors.map((floor) => (
                    <Pressable
                      key={floor.label}
                      testID={`poi-floor-${floor.label}`}
                      accessibilityRole="button"
                      style={styles.poiFloorLink}
                      onPress={() => {
                        setSelectedFloor(floor);
                        setSelectedRoomId(null);
                      }}
                    >
                      <Text style={styles.poiFloorLinkText}>{floor.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}

          <View style={styles.planContainer}>
            <FloorMapViewer
              key={`${selectedBuilding.name}-${selectedFloor.label}-${selectedFloor.asset}`}
              asset={selectedFloor.asset}
              imageWidth={selectedFloor.width}
              imageHeight={selectedFloor.height}
              title={`${selectedBuilding.name} ${selectedFloor.label}`}
              highlights={mapHighlights}
              focusPoint={selectedRoom?.coordinates}
              focusKey={roomFocusKey}
              focusLabel={
                selectedRoom
                  ? selectedRoom.name ?? `Room ${selectedRoom.roomNumber}`
                  : undefined
              }
              focusSubtitle={
                selectedRoom
                  ? `${selectedBuilding.name} · ${selectedFloor.label} · ${selectedRoom.roomNumber}`
                  : undefined
              }
            />
          </View>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  poiBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E8D98A",
    gap: 8,
  },
  poiBannerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  poiBannerTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: INK,
    flexShrink: 1,
  },
  poiBannerClose: {
    fontSize: 20,
    lineHeight: 20,
    color: SUBTLE,
    paddingHorizontal: 4,
  },
  poiLegend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 12,
  },
  poiLegendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  poiSwatch: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 2,
    opacity: 0.8,
  },
  poiLegendText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: SUBTLE,
  },
  poiFloorLink: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  poiFloorLinkText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: ACCENT,
  },
  container: {
    flex: 1,
    backgroundColor: BG,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 54,
    paddingBottom: 14,
    paddingHorizontal: 18,
    backgroundColor: CALVIN_COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 10,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    gap: 8,
  },
  headerTitleGroup: {
    flexShrink: 1,
    justifyContent: "center",
  },
  headerEyebrow: {
    marginTop: 2,
    fontFamily: "Inter_600SemiBold",
    fontSize: 9,
    letterSpacing: 1.1,
    color: GOLD,
  },
  backButton: {
    width: 38,
    height: 38,
    marginRight: 2,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
  },
  backButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 26,
    color: ACCENT,
    lineHeight: 28,
  },
  headerTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: INK,
  },
  searchArea: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
    backgroundColor: BG,
  },
  searchEyebrow: {
    marginBottom: 8,
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 1.1,
    color: CALVIN_COLORS.maroon,
  },
  searchAreaExpanded: {
    flex: 1,
    minHeight: 0,
  },
  searchInput: {
    height: 52,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: INK,
    backgroundColor: CALVIN_COLORS.white,
    shadowColor: CALVIN_COLORS.maroonDark,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  buildingResults: {
    maxHeight: 224,
    marginTop: 10,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    backgroundColor: CALVIN_COLORS.white,
    overflow: "hidden",
  },
  buildingResultsExpanded: {
    flex: 1,
    maxHeight: "100%",
  },
  buildingOption: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  buildingSectionTitle: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 7,
    fontFamily: "Inter_700Bold",
    fontSize: 10,
    letterSpacing: 0.9,
    color: CALVIN_COLORS.maroon,
    textTransform: "uppercase",
  },
  optionPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
  },
  buildingName: {
    flex: 1,
    marginRight: 12,
    fontFamily: "Inter_500Medium",
    fontSize: 15,
    color: INK,
  },
  roomOptionTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  roomOptionSub: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: SUBTLE,
    marginTop: 2,
  },
  floorCount: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: SUBTLE,
  },
  apiSearchStatus: {
    paddingTop: 8,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: SUBTLE,
  },
  noResults: {
    paddingVertical: 14,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: SUBTLE,
  },
  floorPicker: {
    paddingTop: 16,
    backgroundColor: CALVIN_COLORS.white,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  buildingHeaderRow: {
    paddingHorizontal: 20,
    marginBottom: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  selectedBuilding: {
    flex: 1,
    minWidth: 120,
    marginRight: 8,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    color: INK,
  },
  headerActionGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  favoriteFloorButton: {
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CALVIN_COLORS.white,
  },
  favoriteChipSaved: {
    borderColor: "#FCD34D",
    backgroundColor: GOLD_BG,
  },
  favoriteButtonStar: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: INK,
  },
  favoriteButtonStarSaved: {
    color: GOLD,
  },
  exitToCampusButton: {
    backgroundColor: CALVIN_COLORS.maroon,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 11,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
    gap: 4,
  },
  exitToCampusButtonPressed: {
    backgroundColor: CALVIN_COLORS.maroonDark,
    opacity: 0.92,
  },
  exitToCampusButtonIcon: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  exitToCampusButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  floorOptions: {
    paddingHorizontal: 20,
    paddingBottom: 10,
    gap: 8,
  },
  floorOption: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 11,
    backgroundColor: CALVIN_COLORS.white,
  },
  floorOptionActive: {
    borderColor: ACCENT,
    backgroundColor: ACCENT,
  },
  floorOptionText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: INK,
  },
  floorOptionTextActive: {
    color: "#FFFFFF",
  },
  floorRoomsStrip: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 8,
  },
  roomChipGroup: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    backgroundColor: CALVIN_COLORS.white,
    overflow: "hidden",
  },
  roomChipGroupActive: {
    borderColor: ACCENT,
    backgroundColor: ACCENT,
  },
  roomChipMain: {
    paddingVertical: 6,
    paddingLeft: 10,
    paddingRight: 4,
  },
  roomChipText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: INK,
  },
  roomChipTextActive: {
    color: "#FFFFFF",
  },
  roomChipStarButton: {
    paddingVertical: 6,
    paddingLeft: 4,
    paddingRight: 10,
  },
  roomChipStar: {
    fontSize: 13,
    color: SUBTLE,
  },
  planContainer: {
    flex: 1,
    minHeight: 280,
    overflow: "hidden",
    backgroundColor: CALVIN_COLORS.white,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
});