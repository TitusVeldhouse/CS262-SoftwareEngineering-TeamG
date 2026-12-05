import { fireEvent, render } from "@testing-library/react-native";
import type { ReactNode } from "react";
import ZoomableMap from "../components/ZoomableMap";

type GestureCallbacks = {
  onBegin?: (...args: any[]) => void;
  onStart?: (...args: any[]) => void;
  onUpdate?: (...args: any[]) => void;
  onEnd?: (...args: any[]) => void;
  onFinalize?: (...args: any[]) => void;
  onTouchesDown?: (...args: any[]) => void;
  onTouchesUp?: (...args: any[]) => void;
};

type GestureMockState = {
  pinch: GestureCallbacks;
  pan: GestureCallbacks;
  doubleTap: GestureCallbacks;
};

type AnimationMockState = {
  cancelAnimation: jest.Mock;
  withDecay: jest.Mock;
  sharedValues: { get: () => unknown; set: (value: unknown) => void }[];
};

jest.mock("react-native-gesture-handler", () => {
  const mockGestures: GestureMockState = {
    pinch: {},
    pan: {},
    doubleTap: {},
  };

  const createGesture = (name?: keyof GestureMockState) => {
    const callbacks: GestureCallbacks = {};
    const gesture = {
      onBegin: (callback: GestureCallbacks["onBegin"]) => {
        callbacks.onBegin = callback;
        return gesture;
      },
      onStart: (callback: GestureCallbacks["onStart"]) => {
        callbacks.onStart = callback;
        return gesture;
      },
      onEnd: (callback: GestureCallbacks["onEnd"]) => {
        callbacks.onEnd = callback;
        return gesture;
      },
      onUpdate: (callback: GestureCallbacks["onUpdate"]) => {
        callbacks.onUpdate = callback;
        return gesture;
      },
      onFinalize: (callback: GestureCallbacks["onFinalize"]) => {
        callbacks.onFinalize = callback;
        return gesture;
      },
      onTouchesDown: (callback: GestureCallbacks["onTouchesDown"]) => {
        callbacks.onTouchesDown = callback;
        return gesture;
      },
      onTouchesUp: (callback: GestureCallbacks["onTouchesUp"]) => {
        callbacks.onTouchesUp = callback;
        return gesture;
      },
      numberOfTaps: () => gesture,
      maxPointers: () => gesture,
    };
    if (name) mockGestures[name] = callbacks;
    return gesture;
  };

  return {
    GestureDetector: ({ children }: { children: ReactNode }) => children,
    Gesture: {
      Pinch: () => createGesture("pinch"),
      Pan: () => createGesture("pan"),
      Tap: () => createGesture("doubleTap"),
      Simultaneous: () => ({}),
    },
    __mockGestures: mockGestures,
  };
});

jest.mock("react-native-reanimated", () => {
  const { View, Image, Text, ScrollView } = jest.requireActual("react-native");
  const mockAnimations: AnimationMockState = {
    cancelAnimation: jest.fn(),
    withDecay: jest.fn(() => 0),
    sharedValues: [],
  };
  const Animated = { View, Image, Text, ScrollView };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: (initial: unknown) => {
      let value = initial;
      const sharedValue = {
        get: () => value,
        set: (next: unknown) => {
          value = next;
        },
      };
      mockAnimations.sharedValues.push(sharedValue);
      return sharedValue;
    },
    useAnimatedStyle: (callback: () => unknown) => callback(),
    withDecay: mockAnimations.withDecay,
    withTiming: (value: unknown) => value,
    cancelAnimation: mockAnimations.cancelAnimation,
    __mockAnimations: mockAnimations,
  };
});

const gestureMocks = (jest.requireMock("react-native-gesture-handler") as {
  __mockGestures: GestureMockState;
}).__mockGestures;
const animationMocks = (jest.requireMock("react-native-reanimated") as {
  __mockAnimations: AnimationMockState;
}).__mockAnimations;

function getCurrentMapValues() {
  const [scale, translateX, translateY] = animationMocks.sharedValues.slice(-15, -12);
  return {
    scale: scale.get() as number,
    translateX: translateX.get() as number,
    translateY: translateY.get() as number,
  };
}

async function renderCampusMap() {
  const result = await render(
    <ZoomableMap
      source={1}
      imageWidth={2479}
      imageHeight={1944}
      testID="campus-map"
    />,
  );
  await fireEvent(result.getByTestId("campus-map"), "layout", {
    nativeEvent: { layout: { width: 400, height: 600 } },
  });
  return result;
}

function startNewSingleTouchPan() {
  gestureMocks.doubleTap.onTouchesUp?.({ numberOfTouches: 0 });
  gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 1 });
  gestureMocks.pan.onStart?.();
}

describe("ZoomableMap gesture coordination", () => {
  beforeEach(() => {
    animationMocks.cancelAnimation.mockClear();
    animationMocks.withDecay.mockClear();
  });

  it("keeps momentum after a standalone one-finger pan", async () => {
    await renderCampusMap();

    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 120, translationY: -80 });
    const positionWhileDragging = getCurrentMapValues();
    expect(positionWhileDragging.translateX).toBe(120);
    expect(positionWhileDragging.translateY).toBe(-80);

    gestureMocks.pan.onEnd?.({ velocityX: 1200, velocityY: -800 });

    expect(animationMocks.withDecay).toHaveBeenCalledTimes(2);
    const [horizontalDecay, verticalDecay] = animationMocks.withDecay.mock.calls;
    expect(horizontalDecay[0].velocity).toBe(1200);
    expect(horizontalDecay[0].clamp[0]).toBeCloseTo(-242.56);
    expect(horizontalDecay[0].clamp[1]).toBeCloseTo(242.56);
    expect(verticalDecay[0].velocity).toBe(-800);
    expect(verticalDecay[0].clamp).toEqual([-160, 160]);
    expect(positionWhileDragging).toMatchObject({
      translateX: 120,
      translateY: -80,
    });
  });

  it("cancels any ongoing pan drift when a pinch begins", async () => {
    await renderCampusMap();

    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 100, translationY: -60 });
    gestureMocks.pan.onEnd?.({ velocityX: 120, velocityY: -80 });
    gestureMocks.pinch.onBegin?.();

    expect(animationMocks.withDecay).toHaveBeenCalledTimes(2);
    expect(animationMocks.cancelAnimation).toHaveBeenCalledTimes(2);
    const [translateX, translateY] = animationMocks.sharedValues.slice(-14, -12);
    expect(animationMocks.cancelAnimation.mock.calls).toEqual([
      [translateX],
      [translateY],
    ]);
  });

  it("does not apply pan movement when a pinch interrupts an active pan", async () => {
    await renderCampusMap();

    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 10, translationY: 20 });
    gestureMocks.pinch.onBegin?.();
    const pinchPosition = getCurrentMapValues();
    gestureMocks.pan.onUpdate?.({ translationX: 300, translationY: 250 });

    expect(getCurrentMapValues()).toEqual(pinchPosition);
  });

  it("does not resume pan movement when the pinch ends before the interrupted pan", async () => {
    await renderCampusMap();

    gestureMocks.pan.onStart?.();
    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onFinalize?.();
    const pinchPosition = getCurrentMapValues();
    gestureMocks.pan.onUpdate?.({ translationX: 300, translationY: 250 });

    expect(getCurrentMapValues()).toEqual(pinchPosition);
  });

  it("prevents simultaneous pan updates from moving the pinch", async () => {
    await renderCampusMap();

    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 15, translationY: 25 });
    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onStart?.({ focalX: 350, focalY: 500 });
    gestureMocks.pinch.onUpdate?.({
      scale: 2,
      focalX: 360,
      focalY: 510,
    });

    expect(getCurrentMapValues()).toEqual({
      scale: 2,
      translateX: -110,
      translateY: -140,
    });

    gestureMocks.pan.onUpdate?.({ translationX: 800, translationY: 900 });
    expect(getCurrentMapValues()).toEqual({
      scale: 2,
      translateX: -110,
      translateY: -140,
    });

    gestureMocks.pinch.onUpdate?.({
      scale: 3,
      focalX: 380,
      focalY: 530,
    });
    gestureMocks.pinch.onFinalize?.();
    gestureMocks.pan.onUpdate?.({ translationX: 1200, translationY: 1400 });
    gestureMocks.pan.onEnd?.({ velocityX: 300, velocityY: 250 });

    expect(getCurrentMapValues()).toEqual({
      scale: 3,
      translateX: -225,
      translateY: -295,
    });
    expect(animationMocks.withDecay).not.toHaveBeenCalled();
  });

  it("does not apply pan movement when a pinch occurs without an active pan", async () => {
    await renderCampusMap();

    gestureMocks.pinch.onBegin?.();
    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 300, translationY: 250 });

    expect(getCurrentMapValues()).toEqual({
      scale: 1,
      translateX: 0,
      translateY: 0,
    });
  });

  it("does not hand a pinch off to pan when one finger lifts before the other", async () => {
    await renderCampusMap();

    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 1 });
    gestureMocks.pan.onStart?.();
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 2 });
    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onStart?.({ focalX: 200, focalY: 300 });
    gestureMocks.pinch.onUpdate?.({
      scale: 2,
      focalX: 200,
      focalY: 300,
      numberOfPointers: 2,
    });

    gestureMocks.doubleTap.onTouchesUp?.({ numberOfTouches: 1 });
    gestureMocks.pinch.onUpdate?.({
      scale: 1,
      focalX: 300,
      focalY: 300,
      numberOfPointers: 1,
    });

    expect(getCurrentMapValues()).toEqual({
      scale: 2,
      translateX: 0,
      translateY: 0,
    });

    gestureMocks.pinch.onFinalize?.();
    gestureMocks.pan.onStart?.();
    gestureMocks.pan.onUpdate?.({ translationX: 900, translationY: -700 });
    gestureMocks.pan.onEnd?.({ velocityX: 900, velocityY: -700 });

    expect(getCurrentMapValues()).toEqual({
      scale: 2,
      translateX: 0,
      translateY: 0,
    });
    expect(animationMocks.withDecay).not.toHaveBeenCalled();

    gestureMocks.doubleTap.onTouchesUp?.({ numberOfTouches: 0 });
    startNewSingleTouchPan();
    gestureMocks.pan.onEnd?.({ velocityX: 50, velocityY: 25 });

    expect(animationMocks.withDecay).toHaveBeenCalledTimes(2);
  });

  it("allows momentum for a standalone pan after the pinch gesture is over", async () => {
    await renderCampusMap();

    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onFinalize?.();
    startNewSingleTouchPan();
    gestureMocks.pan.onUpdate?.({ translationX: 75, translationY: -45 });
    gestureMocks.pan.onEnd?.({ velocityX: 75, velocityY: -45 });

    expect(animationMocks.withDecay).toHaveBeenCalledTimes(2);
    expect(animationMocks.withDecay).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ velocity: 75 }),
    );
    expect(animationMocks.withDecay).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ velocity: -45 }),
    );
  });

  it("keeps pan momentum bounded at the map's maximum scale", async () => {
    await renderCampusMap();

    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onStart?.({ focalX: 200, focalY: 300 });
    gestureMocks.pinch.onUpdate?.({
      scale: 10,
      focalX: 200,
      focalY: 300,
      numberOfPointers: 2,
    });
    gestureMocks.pinch.onFinalize?.();
    startNewSingleTouchPan();
    gestureMocks.pan.onEnd?.({ velocityX: 5000, velocityY: -5000 });

    expect(animationMocks.withDecay).toHaveBeenCalledTimes(2);
    const [horizontalDecay, verticalDecay] = animationMocks.withDecay.mock.calls;
    expect(horizontalDecay[0].velocity).toBe(5000);
    expect(horizontalDecay[0].clamp[0]).toBeCloseTo(-2155.37);
    expect(horizontalDecay[0].clamp[1]).toBeCloseTo(2155.37);
    expect(verticalDecay[0].velocity).toBe(-5000);
    expect(verticalDecay[0].clamp).toEqual([-1660, 1660]);
  });

  it("zooms by two on a successful one-finger double tap", async () => {
    await renderCampusMap();

    gestureMocks.doubleTap.onBegin?.();
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 1 });
    gestureMocks.doubleTap.onEnd?.({ x: 250, y: 400 }, true);

    expect(getCurrentMapValues()).toEqual({
      scale: 2,
      translateX: -50,
      translateY: -100,
    });
  });

  it("does not apply the double-tap zoom when multiple fingers took part", async () => {
    await renderCampusMap();

    gestureMocks.doubleTap.onBegin?.();
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 1 });
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 2 });
    gestureMocks.doubleTap.onEnd?.({ x: 250, y: 400 }, true);

    expect(getCurrentMapValues()).toEqual({
      scale: 1,
      translateX: 0,
      translateY: 0,
    });
  });

  it("recognizes normal double taps again after rejecting a multi-finger touch", async () => {
    await renderCampusMap();

    gestureMocks.doubleTap.onBegin?.();
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 2 });
    gestureMocks.doubleTap.onEnd?.({ x: 250, y: 400 }, true);
    gestureMocks.doubleTap.onFinalize?.();

    gestureMocks.doubleTap.onBegin?.();
    gestureMocks.doubleTap.onTouchesDown?.({ numberOfTouches: 1 });
    gestureMocks.doubleTap.onEnd?.({ x: 200, y: 300 }, true);

    expect(getCurrentMapValues().scale).toBe(2);
  });

  it("uses the pinch's measured scale instead of jumping to a preset zoom level", async () => {
    await renderCampusMap();

    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onStart?.({ focalX: 200, focalY: 300 });
    gestureMocks.pinch.onUpdate?.({
      scale: 1.35,
      focalX: 200,
      focalY: 300,
      numberOfPointers: 2,
    });

    expect(getCurrentMapValues().scale).toBeCloseTo(1.35);
  });

  it("keeps the pinch focal point stable at maximum zoom after release", async () => {
    await renderCampusMap();
    gestureMocks.pinch.onBegin?.();
    gestureMocks.pinch.onStart?.({
      focalX: 350,
      focalY: 500,
    });
    gestureMocks.pinch.onUpdate?.({
      scale: 10,
      focalX: 360,
      focalY: 510,
      numberOfPointers: 2,
    });

    const zoomedValues = getCurrentMapValues();
    expect(zoomedValues.scale).toBe(6);
    expect(zoomedValues.translateX).toBe(-740);
    expect(zoomedValues.translateY).toBe(-990);

    gestureMocks.pinch.onFinalize?.();
    gestureMocks.pan.onEnd?.({
      velocityX: 300,
      velocityY: 250,
    });

    expect(animationMocks.withDecay).not.toHaveBeenCalled();
    expect(getCurrentMapValues()).toEqual(zoomedValues);
  });
});
