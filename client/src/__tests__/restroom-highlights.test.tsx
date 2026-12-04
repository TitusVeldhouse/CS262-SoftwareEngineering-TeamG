// Restrooms checked on the campus map should be highlighted on the floor plan.
import { renderRouter, screen, fireEvent } from "expo-router/testing-library";

import { FLOOR_PLANS } from "../data/floorplan-manifest";
import {
  FLOOR_POIS,
  HIDDEN_POI_IDS,
  getPoisOnFloor,
  parsePoiType,
} from "../data/points-of-interest";
import { GENERATED_RESTROOMS } from "../data/restrooms.generated";

// Record the highlights the floor plan receives instead of drawing the image.
const mockViewerProps: { title?: string; highlights?: { id: string; fill?: string }[] }[] = [];
jest.mock("../components/FloorMapViewer", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  const { View: mockView } = jest.requireActual<typeof import("react-native")>(
    "react-native",
  );
  return function MockPlanViewer(props: (typeof mockViewerProps)[number]) {
    mockViewerProps.push(props);
    return mockReact.createElement(mockView, { testID: "plan-viewer" });
  };
});

const lastViewerProps = () => mockViewerProps[mockViewerProps.length - 1];

beforeEach(() => {
  mockViewerProps.length = 0;
});

describe("points-of-interest data", () => {
  it("only refers to floor plans that exist, with outlines inside the image", () => {
    for (const poi of FLOOR_POIS) {
      const plan = FLOOR_PLANS.find(
        (p) => p.building === poi.building && p.label === poi.floor,
      );
      expect(plan).toBeDefined();
      expect(poi.outline.length).toBeGreaterThanOrEqual(3);
      for (const [x, y] of poi.outline) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(plan!.width);
        expect(y).toBeLessThanOrEqual(plan!.height);
      }
    }
  });

  it("only hides ids that the generator produced", () => {
    const generatedIds = new Set(GENERATED_RESTROOMS.map((poi) => poi.id));
    for (const id of HIDDEN_POI_IDS) expect(generatedIds).toContain(id);
  });

  it("covers many buildings once generated", () => {
    const buildings = new Set(FLOOR_POIS.map((poi) => poi.building));
    expect(buildings.size).toBeGreaterThan(20);
  });

  it("has unique ids", () => {
    const ids = FLOOR_POIS.map((poi) => poi.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("finds both DeVries Level 1 restrooms", () => {
    const labels = getPoisOnFloor("Devries Hall", "Level 1", "restroom").map(
      (poi) => poi.label,
    );
    expect(labels).toEqual(["Men 138", "Women 140"]);
  });

  it("parses route params and chip names", () => {
    expect(parsePoiType("restroom")).toBe("restroom");
    expect(parsePoiType("Restrooms")).toBe("restroom");
    expect(parsePoiType("nonsense")).toBeNull();
    expect(parsePoiType(undefined)).toBeNull();
  });
});

describe("restrooms on the DeVries floor plan", () => {
  it("starts on the first floor that has restrooms", async () => {
    await renderRouter("src/app", {
      initialUrl: "/room-search?building=Devries%20Hall&poi=restroom",
    });

    expect(screen.getByText("Restrooms on Level 0")).toBeTruthy();
    expect(lastViewerProps().title).toBe("Devries Hall Level 0");
    expect(lastViewerProps().highlights).toHaveLength(
      getPoisOnFloor("Devries Hall", "Level 0", "restroom").length,
    );
  });

  it("highlights both Level 1 restrooms in different colors", async () => {
    await renderRouter("src/app", {
      initialUrl: "/room-search?building=Devries%20Hall&floor=Level%201&poi=restroom",
    });

    expect(screen.getByTestId("poi-banner")).toBeTruthy();
    expect(screen.getByText("Restrooms on Level 1")).toBeTruthy();
    expect(screen.getByText("Men 138")).toBeTruthy();
    expect(screen.getByText("Women 140")).toBeTruthy();

    const props = lastViewerProps();
    expect(props.title).toBe("Devries Hall Level 1");
    const highlights = props.highlights ?? [];
    expect(highlights.map((h) => h.id)).toEqual([
      "DEVRIES-HALL-LEVEL-1-MEN-138",
      "DEVRIES-HALL-LEVEL-1-WOMEN-140",
    ]);
    expect(highlights[0].fill).not.toBe(highlights[1].fill);
  });

  it("shows nothing extra when opened without a point of interest", async () => {
    await renderRouter("src/app", {
      initialUrl: "/room-search?building=Devries%20Hall",
    });

    expect(screen.queryByTestId("poi-banner")).toBeNull();
    expect(lastViewerProps().highlights).toEqual([]);
  });

  it("says so on a floor without mapped restrooms and links to one that has them", async () => {
    await renderRouter("src/app", {
      initialUrl: "/room-search?building=Devries%20Hall&floor=Level%204&poi=restroom",
    });

    expect(screen.getByText("No restrooms mapped on Level 4 yet")).toBeTruthy();
    expect(lastViewerProps().highlights).toEqual([]);

    await fireEvent.press(screen.getByTestId("poi-floor-Level 1"));
    expect(lastViewerProps().title).toBe("Devries Hall Level 1");
    expect(lastViewerProps().highlights).toHaveLength(2);
  });

  it("hides the highlights when the banner is closed", async () => {
    await renderRouter("src/app", {
      initialUrl: "/room-search?building=Devries%20Hall&poi=restroom",
    });

    await fireEvent.press(screen.getByTestId("poi-banner-close"));
    expect(screen.queryByTestId("poi-banner")).toBeNull();
    expect(lastViewerProps().highlights).toEqual([]);
  });
});

describe("Restrooms filter on the campus map", () => {
  it("opens the DeVries floor plan with restrooms highlighted", async () => {
    await renderRouter("src/app", { initialUrl: "/finder?building=DeVries%20Hall" });

    await fireEvent.press(screen.getByTestId("poi-Restrooms"));
    expect(screen.getByTestId("floor-plan-poi-summary")).toHaveTextContent(
      /^Restrooms on floor plans: Level 0 \(\d+\), Level 1 \(2\), Level 2 \(2\), Level 3 \(2\)$/,
    );

    await fireEvent.press(screen.getByTestId("enter-building-button"));
    expect(screen.getByTestId("room-search-screen")).toBeTruthy();
    expect(screen.getByText("Restrooms on Level 0")).toBeTruthy();
    expect(lastViewerProps().highlights?.length).toBeGreaterThan(0);
  });
});
