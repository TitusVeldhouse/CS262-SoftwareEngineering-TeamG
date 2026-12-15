import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Circle, G, Polygon, Polyline, Rect, Text as SvgText } from "react-native-svg";
import {
  calculateDynamicMinScale,
  calculateMapFrame,
  calculatePanLimitsFromDimensions,
  clampMapScale,
  clampPanOffset,
} from "./map-geometry";
import { CALVIN_COLORS } from "../theme/colors";

// Overlay points use source-PNG pixels so they stay aligned at every zoom level.
type MapPoint = readonly [number, number];
export type MapFocusPoint = readonly [number, number];
const MAX_SCALE = 5;

export type RoomHighlight = {
  id: string;
  points: readonly MapPoint[];
  /** Defaults to the CalvinFinder maroon-and-gold selected-room style. */
  fill?: string;
  stroke?: string;
};

export type RoutePath = {
  id: string;
  points: readonly MapPoint[];
};

type FloorMapViewerProps = {
  asset: number;
  title: string;
  imageWidth: number;
  imageHeight: number;
  highlights?: readonly RoomHighlight[];
  routes?: readonly RoutePath[];
  /** Selected room coordinates in the original floor-plan image pixel space. */
  focusPoint?: MapFocusPoint;
  /** Increment to refocus when the same room is selected again. */
  focusKey?: number;
  /** Human-readable selected room name for the map marker and destination card. */
  focusLabel?: string;
  /** Building and floor details shown below the selected room name. */
  focusSubtitle?: string;
};

type Size = {
  width: number;
  height: number;
};

function toSvgPoints(points: readonly MapPoint[]) {
  return points.map(([x, y]) => `${x},${y}`).join(" ");
}

export default function FloorMapViewer({
  asset,
  title,
  imageWidth,
  imageHeight,
  highlights = [],
  routes = [],
  focusPoint,
  focusKey = 0,
  focusLabel,
  focusSubtitle,
}: FloorMapViewerProps) {
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const isFirstLayout = useRef(true);

  const mapFrame = calculateMapFrame(
    imageWidth,
    imageHeight,
    viewport.width,
    viewport.height,
  );
  const mapWidth = mapFrame.width;
  const mapHeight = mapFrame.height;
  const dynamicMinScale = calculateDynamicMinScale(imageWidth, imageHeight);

  const scale = useSharedValue(1);
  const pinchStartScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);

  const sharedMapWidth = useSharedValue(0);
  const sharedMapHeight = useSharedValue(0);
  const sharedViewportW = useSharedValue(0);
  const sharedViewportH = useSharedValue(0);

  useEffect(() => {
    sharedMapWidth.set(mapWidth);
    sharedMapHeight.set(mapHeight);
    sharedViewportW.set(viewport.width);
    sharedViewportH.set(viewport.height);
  }, [
    mapWidth,
    mapHeight,
    viewport.width,
    viewport.height,
    sharedMapWidth,
    sharedMapHeight,
    sharedViewportW,
    sharedViewportH,
  ]);

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      pinchStartScale.set(scale.get());
    })
    .onUpdate((event) => {
      const nextScale = clampMapScale(
        pinchStartScale.get() * event.scale,
        dynamicMinScale,
        MAX_SCALE,
      );
      scale.set(nextScale);
      const limits = calculatePanLimitsFromDimensions(
        sharedMapWidth.get(),
        sharedMapHeight.get(),
        nextScale,
        sharedViewportW.get(),
        sharedViewportH.get(),
      );
      translateX.set(clampPanOffset(translateX.get(), limits.minX, limits.maxX));
      translateY.set(clampPanOffset(translateY.get(), limits.minY, limits.maxY));
    });

  // Leave two-finger input exclusively to the pinch recognizer.
  const pan = Gesture.Pan().maxPointers(1)
    .onBegin(() => {
      panStartX.set(translateX.get());
      panStartY.set(translateY.get());
      runOnJS(setIsPanning)(true);
    })
    .onUpdate((event) => {
      const currentScale = scale.get();
      const limits = calculatePanLimitsFromDimensions(
        sharedMapWidth.get(),
        sharedMapHeight.get(),
        currentScale,
        sharedViewportW.get(),
        sharedViewportH.get(),
      );
      const rawX = panStartX.get() + event.translationX;
      const rawY = panStartY.get() + event.translationY;
      translateX.set(clampPanOffset(rawX, limits.minX, limits.maxX));
      translateY.set(clampPanOffset(rawY, limits.minY, limits.maxY));
    })
    .onFinalize(() => {
      runOnJS(setIsPanning)(false);
    });

  // One transform keeps the raster and its SVG highlights/routes in sync.
  const mapGesture = Gesture.Simultaneous(pan, pinch);
  const mapTransform = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.get() },
      { translateY: translateY.get() },
      { scale: scale.get() },
    ],
  }));

  const recalibrateMap = (animated = false) => {
    if (animated) {
      scale.set(withTiming(1, { duration: 160 }));
      translateX.set(withTiming(0, { duration: 160 }));
      translateY.set(withTiming(0, { duration: 160 }));
    } else {
      scale.set(1);
      translateX.set(0);
      translateY.set(0);
    }
  };

  // Reset the view only when a different plan is shown, not on every render.
  useEffect(() => {
    recalibrateMap(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset, imageWidth, imageHeight]);

  useEffect(() => {
    if (viewport.width > 0 && viewport.height > 0 && isFirstLayout.current) {
      isFirstLayout.current = false;
      recalibrateMap(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.width, viewport.height]);

  const isLoading =
    !failed && (!loaded || viewport.width === 0 || viewport.height === 0);

  const zoomBy = (factor: number) => {
    const nextScale = clampMapScale(scale.get() * factor, dynamicMinScale, MAX_SCALE);
    scale.set(withTiming(nextScale, { duration: 140 }));
    const limits = calculatePanLimitsFromDimensions(
      mapWidth,
      mapHeight,
      nextScale,
      viewport.width,
      viewport.height,
    );
    translateX.set(
      withTiming(
        clampPanOffset(translateX.get(), limits.minX, limits.maxX),
        { duration: 140 },
      ),
    );
    translateY.set(
      withTiming(
        clampPanOffset(translateY.get(), limits.minY, limits.maxY),
        { duration: 140 },
      ),
    );
  };

  const fitMap = () => {
    recalibrateMap(true);
  };

  // Focus the selected room while keeping the image and SVG overlay aligned.
  // Coordinates are supplied in the original PNG's pixel space.
  const focusRoom = (animated = true) => {
    if (
      !focusPoint ||
      viewport.width <= 0 ||
      viewport.height <= 0 ||
      imageWidth <= 0 ||
      imageHeight <= 0
    ) {
      return;
    }

    const [rawX, rawY] = focusPoint;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;

    const imageX = Math.max(0, Math.min(imageWidth, rawX));
    const imageY = Math.max(0, Math.min(imageHeight, rawY));
    const targetScale = clampMapScale(2.35, dynamicMinScale, MAX_SCALE);

    // React Native scales the map around its center. Calculate the translation
    // required to place the selected image coordinate at the viewport center.
    const mapCenterX = mapFrame.left + mapWidth / 2;
    const mapCenterY = mapFrame.top + mapHeight / 2;
    const pointX = mapFrame.left + (imageX / imageWidth) * mapWidth;
    const pointY = mapFrame.top + (imageY / imageHeight) * mapHeight;
    const scaledPointX = mapCenterX + (pointX - mapCenterX) * targetScale;
    const scaledPointY = mapCenterY + (pointY - mapCenterY) * targetScale;
    const limits = calculatePanLimitsFromDimensions(
      mapWidth,
      mapHeight,
      targetScale,
      viewport.width,
      viewport.height,
    );
    const nextX = clampPanOffset(
      viewport.width / 2 - scaledPointX,
      limits.minX,
      limits.maxX,
    );
    const nextY = clampPanOffset(
      viewport.height / 2 - scaledPointY,
      limits.minY,
      limits.maxY,
    );

    if (animated) {
      scale.set(withTiming(targetScale, { duration: 420 }));
      translateX.set(withTiming(nextX, { duration: 420 }));
      translateY.set(withTiming(nextY, { duration: 420 }));
    } else {
      scale.set(targetScale);
      translateX.set(nextX);
      translateY.set(nextY);
    }
  };

  // Automatically bring a newly selected room into view once the plan has a
  // measured viewport. focusKey also supports re-selecting the same room.
  useEffect(() => {
    if (!focusPoint || viewport.width <= 0 || viewport.height <= 0) return;
    focusRoom(true);
    // focusRoom reads the current layout and shared values intentionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    focusPoint?.[0],
    focusPoint?.[1],
    focusKey,
    viewport.width,
    viewport.height,
    mapWidth,
    mapHeight,
  ]);

  return (
    <View style={styles.root} testID="plan-viewer">
      <View
        style={styles.mapStage}
        testID="map-stage"
        onLayout={({ nativeEvent }) => {
          const { width, height } = nativeEvent.layout;
          if (width > 0 && height > 0) {
            setViewport({ width, height });
          }
        }}
        // @ts-ignore - onWheel is supported on web for trackpad and mouse wheel scrolling
        onWheel={(e: any) => {
          const currentScale = scale.get();
          const limits = calculatePanLimitsFromDimensions(
            mapWidth,
            mapHeight,
            currentScale,
            viewport.width,
            viewport.height,
          );
          if (e?.nativeEvent?.deltaY) {
            const nextY = translateY.get() - e.nativeEvent.deltaY;
            translateY.set(clampPanOffset(nextY, limits.minY, limits.maxY));
          }
          if (e?.nativeEvent?.deltaX) {
            const nextX = translateX.get() - e.nativeEvent.deltaX;
            translateX.set(clampPanOffset(nextX, limits.minX, limits.maxX));
          }
        }}
      >
        {failed ? (
          <Text style={styles.message} testID="plan-load-error">
            This floor plan could not be loaded.
          </Text>
        ) : (
          <>
            <GestureDetector gesture={mapGesture}>
              <View
                style={[
                  styles.gestureSurface,
                  // @ts-ignore - cursor affordance for desktop mouse click-and-drag
                  { cursor: isPanning ? "grabbing" : "grab" },
                ]}
                collapsable={false}
                testID="map-gesture-surface"
              >
                <Animated.View
                  style={[
                    styles.mapSurface,
                    {
                      width: mapWidth,
                      height: mapHeight,
                      left: mapFrame.left,
                      top: mapFrame.top,
                    },
                    mapTransform,
                  ]}
                  testID="map-surface"
                >
                <Image
                  source={asset}
                  resizeMode="stretch"
                  style={[
                    StyleSheet.absoluteFill,
                    // Explicit size: on web the image otherwise renders at the
                    // PNG's own pixel size and drifts away from the SVG overlay.
                    { width: "100%", height: "100%" },
                    // @ts-ignore - prevent ghost image drag on web
                    { userSelect: "none" },
                  ]}
                  // @ts-ignore
                  draggable={false}
                  onLoad={() => setLoaded(true)}
                  onError={() => setFailed(true)}
                  accessibilityLabel={title}
                  testID="floor-plan-image"
                />
                <Svg
                  width={mapWidth}
                  height={mapHeight}
                  // Keep overlay coordinates in the original image's pixel space.
                  viewBox={`0 0 ${imageWidth} ${imageHeight}`}
                  preserveAspectRatio="none"
                  style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}
                  testID="map-overlay"
                >
                    {highlights.map((highlight) => (
                      <Polygon
                        key={highlight.id}
                        points={toSvgPoints(highlight.points)}
                        fill={highlight.fill ?? CALVIN_COLORS.maroon}
                        fillOpacity={0.24}
                        stroke={highlight.stroke ?? CALVIN_COLORS.maroonDark}
                        strokeWidth={5}
                      />
                    ))}
                    {focusPoint && (
                      <G testID="selected-room-marker">
                        <Circle
                          cx={focusPoint[0]}
                          cy={focusPoint[1]}
                          r={52}
                          fill={CALVIN_COLORS.gold}
                          fillOpacity={0.18}
                        />
                        <Circle
                          cx={focusPoint[0]}
                          cy={focusPoint[1]}
                          r={35}
                          fill={CALVIN_COLORS.gold}
                          fillOpacity={0.28}
                          stroke={CALVIN_COLORS.gold}
                          strokeWidth={7}
                        />
                        <Circle
                          cx={focusPoint[0]}
                          cy={focusPoint[1]}
                          r={23}
                          fill={CALVIN_COLORS.maroon}
                          stroke={CALVIN_COLORS.white}
                          strokeWidth={5}
                        />
                        <Circle
                          cx={focusPoint[0]}
                          cy={focusPoint[1]}
                          r={8}
                          fill={CALVIN_COLORS.gold}
                          stroke={CALVIN_COLORS.white}
                          strokeWidth={2}
                        />
                        <Rect
                          x={focusPoint[0] - 104}
                          y={focusPoint[1] - 94}
                          width={208}
                          height={38}
                          rx={12}
                          fill={CALVIN_COLORS.maroon}
                          stroke={CALVIN_COLORS.gold}
                          strokeWidth={4}
                        />
                        <SvgText
                          x={focusPoint[0]}
                          y={focusPoint[1] - 69}
                          textAnchor="middle"
                          fontSize={17}
                          fontWeight="bold"
                          fill={CALVIN_COLORS.white}
                        >
                          {(focusLabel ?? "Selected room").length > 20
                            ? `${(focusLabel ?? "Selected room").slice(0, 18)}…`
                            : focusLabel ?? "Selected room"}
                        </SvgText>
                      </G>
                    )}
                    {routes.map((route) => {
                      const start = route.points[0];
                      const end = route.points[route.points.length - 1];
                      return (
                        <G key={route.id}>
                          <Polyline
                            points={toSvgPoints(route.points)}
                            fill="none"
                            stroke={CALVIN_COLORS.gold}
                            strokeWidth={13}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          <Polyline
                            points={toSvgPoints(route.points)}
                            fill="none"
                            stroke={CALVIN_COLORS.maroon}
                            strokeWidth={6}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                          {start && (
                            <Circle
                              cx={start[0]}
                              cy={start[1]}
                              r={13}
                              fill={CALVIN_COLORS.gold}
                              stroke={CALVIN_COLORS.white}
                              strokeWidth={3}
                            />
                          )}
                          {end && (
                            <Circle
                              cx={end[0]}
                              cy={end[1]}
                              r={13}
                              fill={CALVIN_COLORS.maroon}
                              stroke={CALVIN_COLORS.white}
                              strokeWidth={3}
                            />
                          )}
                        </G>
                      );
                    })}
                </Svg>
              </Animated.View>
            </View>
          </GestureDetector>

            {isLoading && (
              <View style={[styles.loading, { pointerEvents: "none" }]}>
                <ActivityIndicator color={CALVIN_COLORS.maroon} testID="plan-loading" />
              </View>
            )}

            <View style={styles.mapControls}>
              <Pressable
                testID="zoom-in"
                accessibilityRole="button"
                accessibilityLabel="Zoom in"
                style={({ pressed }) => [
                  styles.mapControl,
                  pressed && styles.mapControlPressed,
                ]}
                onPress={() => zoomBy(1.5)}
              >
                <Text style={styles.mapControlText}>+</Text>
              </Pressable>
              <Pressable
                testID="zoom-out"
                accessibilityRole="button"
                accessibilityLabel="Zoom out"
                style={({ pressed }) => [
                  styles.mapControl,
                  pressed && styles.mapControlPressed,
                ]}
                onPress={() => zoomBy(1 / 1.5)}
              >
                <Text style={styles.mapControlText}>-</Text>
              </Pressable>
              <Pressable
                testID="reset-map"
                accessibilityRole="button"
                accessibilityLabel="Center and fit map"
                style={({ pressed }) => [
                  styles.fitControl,
                  pressed && styles.fitControlPressed,
                ]}
                onPress={fitMap}
              >
                <Text style={styles.fitControlText}>Fit</Text>
              </Pressable>
            </View>

            {focusLabel && (
              <View style={styles.destinationCard} testID="room-destination-card">
                <View style={styles.destinationTextWrap}>
                  <Text style={styles.destinationEyebrow}>SELECTED DESTINATION</Text>
                  <Text style={styles.destinationTitle} numberOfLines={1}>
                    {focusLabel}
                  </Text>
                  <Text style={styles.destinationSubtitle} numberOfLines={1}>
                    {focusSubtitle ?? title}
                  </Text>
                </View>
                {focusPoint ? (
                  <Pressable
                    testID="focus-on-room"
                    accessibilityRole="button"
                    accessibilityLabel={`Focus on ${focusLabel}`}
                    style={({ pressed }) => [
                      styles.focusRoomButton,
                      pressed && styles.focusRoomButtonPressed,
                    ]}
                    onPress={() => focusRoom(true)}
                  >
                    <Text style={styles.focusRoomButtonIcon}>⌖</Text>
                    <Text style={styles.focusRoomButtonText}>Focus</Text>
                  </Pressable>
                ) : (
                  <Text style={styles.focusUnavailable}>
                    Location not mapped
                  </Text>
                )}
              </View>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: CALVIN_COLORS.surface,
  },
  mapStage: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: CALVIN_COLORS.mapBackground,
  },
  gestureSurface: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  mapSurface: {
    position: "absolute",
    flexShrink: 0,
    backgroundColor: CALVIN_COLORS.surface,
    elevation: 2,
  },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  mapControls: {
    position: "absolute",
    top: 14,
    right: 14,
    gap: 9,
    padding: 7,
    borderRadius: 18,
    backgroundColor: "rgba(255, 252, 250, 0.94)",
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    shadowColor: CALVIN_COLORS.maroonDark,
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  mapControl: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: CALVIN_COLORS.white,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.maroonLight,
  },
  mapControlPressed: {
    backgroundColor: CALVIN_COLORS.maroonLight,
    borderColor: CALVIN_COLORS.maroon,
  },
  mapControlText: {
    fontFamily: "Inter_700Bold",
    fontSize: 25,
    lineHeight: 29,
    color: CALVIN_COLORS.maroon,
  },
  fitControl: {
    minWidth: 48,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.gold,
  },
  fitControlPressed: {
    backgroundColor: CALVIN_COLORS.gold,
    borderColor: CALVIN_COLORS.goldDark,
  },
  fitControlText: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    color: CALVIN_COLORS.goldDark,
    letterSpacing: 0.4,
  },
  destinationCard: {
    position: "absolute",
    left: 14,
    right: 78,
    bottom: 14,
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    backgroundColor: "rgba(255, 252, 250, 0.97)",
    shadowColor: CALVIN_COLORS.maroonDark,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 5,
  },
  destinationTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  destinationEyebrow: {
    fontFamily: "Inter_700Bold",
    fontSize: 9,
    letterSpacing: 1,
    color: CALVIN_COLORS.goldDark,
    marginBottom: 3,
  },
  destinationTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    color: CALVIN_COLORS.maroon,
  },
  destinationSubtitle: {
    fontFamily: "Inter_500Medium",
    fontSize: 11,
    color: CALVIN_COLORS.subtle,
    marginTop: 2,
  },
  focusRoomButton: {
    minWidth: 78,
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: CALVIN_COLORS.goldLight,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.gold,
  },
  focusRoomButtonPressed: {
    backgroundColor: CALVIN_COLORS.gold,
  },
  focusRoomButtonIcon: {
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    color: CALVIN_COLORS.maroon,
  },
  focusRoomButtonText: {
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    color: CALVIN_COLORS.maroon,
  },
  focusUnavailable: {
    maxWidth: 84,
    fontFamily: "Inter_600SemiBold",
    fontSize: 10,
    lineHeight: 13,
    color: CALVIN_COLORS.subtle,
    textAlign: "right",
  },
  message: {
    marginHorizontal: 20,
    marginVertical: 24,
    paddingHorizontal: 22,
    paddingVertical: 20,
    overflow: "hidden",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: CALVIN_COLORS.border,
    backgroundColor: CALVIN_COLORS.surface,
    fontFamily: "Inter_500Medium",
    fontSize: 14,
    lineHeight: 21,
    color: CALVIN_COLORS.subtle,
    textAlign: "center",
  },
});
