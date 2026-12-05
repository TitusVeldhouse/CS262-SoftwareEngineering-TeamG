// A pannable, zoomable image with markers placed on it (used for the campus map).
//
// - Drag to pan (with a little momentum), pinch to zoom around your fingers,
//   double-tap to zoom in where you tapped.
// - On web, the mouse wheel / trackpad zooms around the cursor and
//   horizontal scrolling pans.
// - Markers (<MapMarker x={0.3} y={0.6}>) sit at a fraction of the image's
//   width/height and keep the same on-screen size at every zoom level. They
//   are drawn in their own layer above the map (not inside the zoomed
//   image), so their text and edges stay sharp at every zoom: browsers draw
//   a zoomed layer at its normal size and stretch it, which blurs anything
//   inside it.
// - Changing `focus.key` animates the map so that point is centered.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

export type MapFocus = {
  /** 0..1 across the image */
  x: number;
  /** 0..1 down the image */
  y: number;
  /** Zoom to use; defaults to the current zoom (but at least `minFocusScale`). */
  scale?: number;
  /** Change this to re-run the animation, even for the same point. */
  key: string | number;
};

type ZoomableMapProps = {
  source: ImageSourcePropType;
  imageWidth: number;
  imageHeight: number;
  children?: ReactNode;
  focus?: MapFocus;
  /** Where focused points land vertically (0 = top, 1 = bottom). */
  focusY?: number;
  /** Selecting a marker zooms in to at least this level. */
  minFocusScale?: number;
  maxScale?: number;
  /** Extra buttons shown under the zoom buttons. */
  extraControls?: ReactNode;
  /** Pushes the zoom buttons down, e.g. below a search bar. */
  controlsTop?: number;
  testID?: string;
  imageTestID?: string;
  accessibilityLabel?: string;
};

type MapView = {
  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;
  /** Viewport and map (at zoom 1) sizes in screen pixels. */
  dims: SharedValue<{
    vw: number;
    vh: number;
    mw: number;
    mh: number;
    min: number;
    max: number;
  }>;
};

const MapViewContext = createContext<MapView | null>(null);

// Room to pan past the edges so markers there can be moved out from under
// the search bar and bottom card.
const EDGE_X = 60;
const EDGE_Y = 160;
const ANIMATION_MS = 260;

function clamp(value: number, min: number, max: number) {
  "worklet";
  return Math.min(max, Math.max(min, value));
}

// How far the map may move from center at a given zoom.
function panLimit(mapSize: number, scale: number, viewSize: number, edge: number) {
  "worklet";
  return Math.max(0, (mapSize * scale - viewSize) / 2) + edge;
}

export function MapMarker({
  x,
  y,
  zIndex,
  children,
}: {
  x: number;
  y: number;
  zIndex?: number;
  children: ReactNode;
}) {
  const view = useContext(MapViewContext);
  // Where this point of the image is on screen right now. The map is
  // centered in the viewport, then moved by translate and zoomed by scale
  // around its center.
  const position = useAnimatedStyle(() => {
    if (!view) return {};
    const d = view.dims.get();
    const s = view.scale.get();
    return {
      transform: [
        { translateX: d.vw / 2 + view.translateX.get() + (x - 0.5) * d.mw * s },
        { translateY: d.vh / 2 + view.translateY.get() + (y - 0.5) * d.mh * s },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.marker, { zIndex }, position]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Style that fades a marker's extra content (like a name label) in once the
 * map is zoomed in enough that the whole map is at least `minMapWidth`
 * pixels wide on screen, and out again below that.
 */
export function useZoomReveal(minMapWidth: number) {
  const view = useContext(MapViewContext);
  return useAnimatedStyle(() => {
    const shown = view ? view.dims.get().mw * view.scale.get() : 0;
    return { opacity: withTiming(shown >= minMapWidth ? 1 : 0, { duration: 150 }) };
  });
}

export default function ZoomableMap({
  source,
  imageWidth,
  imageHeight,
  children,
  focus,
  focusY = 0.5,
  minFocusScale = 1,
  maxScale = 6,
  extraControls,
  controlsTop = 16,
  testID,
  imageTestID,
  accessibilityLabel,
}: ZoomableMapProps) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const stageRef = useRef<ComponentRef<typeof View>>(null);

  // At zoom 1 the image covers the whole viewport; zooming out to minScale
  // shows all of it.
  const cover =
    viewport.width > 0 && viewport.height > 0
      ? Math.max(viewport.width / imageWidth, viewport.height / imageHeight)
      : 0;
  const mapWidth = imageWidth * cover;
  const mapHeight = imageHeight * cover;
  const minScale =
    cover > 0 ? Math.min(viewport.width / mapWidth, viewport.height / mapHeight) : 1;

  const scale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const pinchStartScale = useSharedValue(1);
  const pinchStartX = useSharedValue(0);
  const pinchStartY = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);
  // Keep the interruption latched if the pan ends after the pinch finalizes.
  const panInterruptedByPinch = useSharedValue(false);
  const pinchActive = useSharedValue(false);
  const touchSequenceActive = useSharedValue(false);
  const touchSequenceHadPinch = useSharedValue(false);
  const dims = useSharedValue({ vw: 0, vh: 0, mw: 0, mh: 0, min: 1, max: maxScale });

  useEffect(() => {
    dims.set({
      vw: viewport.width,
      vh: viewport.height,
      mw: mapWidth,
      mh: mapHeight,
      min: minScale,
      max: maxScale,
    });
  }, [dims, viewport.width, viewport.height, mapWidth, mapHeight, minScale, maxScale]);

  // Move so the image point under (focalX, focalY) at `fromScale`/`fromX`/`fromY`
  // ends up under (toFocalX, toFocalY) at `nextScale`.
  const placeAt = (
    nextScale: number,
    fromScale: number,
    fromX: number,
    fromY: number,
    focalX: number,
    focalY: number,
    toFocalX: number,
    toFocalY: number,
    animated: boolean,
  ) => {
    "worklet";
    const d = dims.get();
    const s = clamp(nextScale, d.min, d.max);
    const cx = d.vw / 2;
    const cy = d.vh / 2;
    // Image point (relative to the map's center, unscaled) under the focal point.
    const qx = (focalX - cx - fromX) / fromScale;
    const qy = (focalY - cy - fromY) / fromScale;
    const limX = panLimit(d.mw, s, d.vw, EDGE_X);
    const limY = panLimit(d.mh, s, d.vh, EDGE_Y);
    const tx = clamp(toFocalX - cx - s * qx, -limX, limX);
    const ty = clamp(toFocalY - cy - s * qy, -limY, limY);
    if (animated) {
      scale.set(withTiming(s, { duration: ANIMATION_MS }));
      translateX.set(withTiming(tx, { duration: ANIMATION_MS }));
      translateY.set(withTiming(ty, { duration: ANIMATION_MS }));
    } else {
      scale.set(s);
      translateX.set(tx);
      translateY.set(ty);
    }
  };

  const zoomAround = (factor: number, focalX: number, focalY: number, animated: boolean) => {
    "worklet";
    const s = scale.get();
    const x = translateX.get();
    const y = translateY.get();
    placeAt(s * factor, s, x, y, focalX, focalY, focalX, focalY, animated);
  };

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      pinchStartScale.set(scale.get());
      pinchStartX.set(translateX.get());
      pinchStartY.set(translateY.get());
      startFocalX.set(event.focalX);
      startFocalY.set(event.focalY);
    })
    .onBegin(() => {
      pinchActive.set(true);
      panInterruptedByPinch.set(true);
      touchSequenceHadPinch.set(true);
      cancelAnimation(translateX);
      cancelAnimation(translateY);
    })
    .onFinalize(() => {
      pinchActive.set(false);
    })
    .onUpdate((event) => {
      if (event.numberOfPointers < 2) return;
      // Keeps the spot between the fingers under the fingers, which also
      // lets two fingers drag the map.
      placeAt(
        pinchStartScale.get() * event.scale,
        pinchStartScale.get(),
        pinchStartX.get(),
        pinchStartY.get(),
        startFocalX.get(),
        startFocalY.get(),
        event.focalX,
        event.focalY,
        false,
      );
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      if (!touchSequenceHadPinch.get()) panInterruptedByPinch.set(false);
      panStartX.set(translateX.get());
      panStartY.set(translateY.get());
    })
    .onUpdate((event) => {
      if (pinchActive.get() || panInterruptedByPinch.get()) return;
      const d = dims.get();
      const s = scale.get();
      const limX = panLimit(d.mw, s, d.vw, EDGE_X);
      const limY = panLimit(d.mh, s, d.vh, EDGE_Y);
      translateX.set(clamp(panStartX.get() + event.translationX, -limX, limX));
      translateY.set(clamp(panStartY.get() + event.translationY, -limY, limY));
    })
    .onEnd((event) => {
      if (panInterruptedByPinch.get()) return;
      const d = dims.get();
      const s = scale.get();
      const limX = panLimit(d.mw, s, d.vw, EDGE_X);
      const limY = panLimit(d.mh, s, d.vh, EDGE_Y);
      translateX.set(withDecay({ velocity: event.velocityX, clamp: [-limX, limX] }));
      translateY.set(withDecay({ velocity: event.velocityY, clamp: [-limY, limY] }));
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onTouchesDown((event) => {
      if (event.numberOfTouches === 1 && !touchSequenceActive.get()) {
        touchSequenceActive.set(true);
        touchSequenceHadPinch.set(false);
        panInterruptedByPinch.set(false);
      } else if (event.numberOfTouches > 1) {
        touchSequenceHadPinch.set(true);
        panInterruptedByPinch.set(true);
      }
    })
    .onTouchesUp((event) => {
      if (event.numberOfTouches === 0) touchSequenceActive.set(false);
    })
    .onEnd((event, success) => {
      if (!success || touchSequenceHadPinch.get()) return;
      zoomAround(2, event.x, event.y, true);
    });

  const gesture = Gesture.Simultaneous(pan, pinch, doubleTap);

  const mapView: MapView = { scale, translateX, translateY, dims };

  const mapTransform = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.get() },
      { translateY: translateY.get() },
      { scale: scale.get() },
    ],
  }));

  // Center on `focus` whenever its key changes (instantly the first time).
  const hasFocused = useRef(false);
  useEffect(() => {
    if (!focus || cover === 0) return;
    const animated = hasFocused.current;
    hasFocused.current = true;
    const s = clamp(
      focus.scale ?? Math.max(scale.get(), minFocusScale),
      minScale,
      maxScale,
    );
    const px = (focus.x - 0.5) * mapWidth;
    const py = (focus.y - 0.5) * mapHeight;
    const cx = viewport.width / 2;
    const cy = viewport.height / 2;
    // With translate 0 and scale 1, image point p is at (cx + px, cy + py).
    placeAt(s, 1, 0, 0, cx + px, cy + py, cx, viewport.height * focusY, animated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key, cover]);

  // Web: wheel/trackpad zoom. Registered by hand so preventDefault works
  // (stops the browser zooming the whole page on trackpad pinch).
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = stageRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const fx = event.clientX - rect.left;
      const fy = event.clientY - rect.top;
      if (event.ctrlKey) {
        // Trackpad pinch.
        zoomAround(Math.exp(-event.deltaY * 0.01), fx, fy, false);
      } else if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
        const d = dims.get();
        const limX = panLimit(d.mw, scale.get(), d.vw, EDGE_X);
        translateX.set(clamp(translateX.get() - event.deltaX, -limX, limX));
      } else {
        const lines = event.deltaMode === 1 ? 33 : 1;
        zoomAround(Math.exp(-event.deltaY * lines * 0.0015), fx, fy, false);
      }
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoomButton = (factor: number) =>
    zoomAround(factor, viewport.width / 2, viewport.height * focusY, true);

  return (
    <View
      ref={stageRef}
      style={styles.stage}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        if (width > 0 && height > 0) setViewport({ width, height });
      }}
    >
      <GestureDetector gesture={gesture}>
        <View
          style={[styles.gestureSurface, Platform.OS === "web" && styles.grab]}
          collapsable={false}
        >
          <Animated.View
            style={[
              styles.surface,
              {
                width: mapWidth,
                height: mapHeight,
                left: (viewport.width - mapWidth) / 2,
                top: (viewport.height - mapHeight) / 2,
              },
              mapTransform,
            ]}
          >
            <Image
              source={source}
              resizeMode="stretch"
              style={[
                StyleSheet.absoluteFill,
                { width: "100%", height: "100%" },
                // @ts-ignore - stops the browser's ghost-image drag on web
                { userSelect: "none" },
              ]}
              // @ts-ignore - web only
              draggable={false}
              testID={imageTestID}
            />
          </Animated.View>
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <MapViewContext.Provider value={mapView}>{children}</MapViewContext.Provider>
          </View>
        </View>
      </GestureDetector>

      <View style={[styles.controls, { top: controlsTop }]}>
        <Pressable
          testID="zoom-in"
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
          style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}
          onPress={() => zoomButton(1.6)}
        >
          <Text style={styles.controlText}>+</Text>
        </Pressable>
        <Pressable
          testID="zoom-out"
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
          style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}
          onPress={() => zoomButton(1 / 1.6)}
        >
          <Text style={styles.controlText}>−</Text>
        </Pressable>
        {extraControls}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#EEF1F4",
  },
  gestureSurface: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  grab: {
    // @ts-ignore - web only
    cursor: "grab",
    touchAction: "none",
  },
  surface: {
    position: "absolute",
    backgroundColor: "#FFFFFF",
  },
  marker: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  controls: {
    position: "absolute",
    right: 16,
    gap: 8,
    alignItems: "flex-end",
    zIndex: 6,
  },
  controlButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6EAF0",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  controlPressed: {
    backgroundColor: "#F1F5F9",
  },
  controlText: {
    fontSize: 22,
    lineHeight: 24,
    fontWeight: "600",
    color: "#101828",
  },
});
