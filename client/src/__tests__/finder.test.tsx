// `renderRouter` boots the real expo-router route tree (from src/app) instead
// of rendering the Finder component in isolation, so these tests exercise
// actual navigation the same way a user would trigger it.
import { renderRouter, screen, fireEvent, within } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import {
  LOCATIONS,
  POINTS_OF_INTEREST,
  CAMPUS_TO_MANIFEST_BUILDINGS,
} from "../app/finder";
import { BUILDINGS } from "../data/room-search-data";
import { FLOOR_POIS, POI_FILTER_TYPES } from "../data/points-of-interest";

jest.mock("../components/FloorMapViewer", () => {
  const mockReact = jest.requireActual<typeof import("react")>("react");
  const { View: mockView } = jest.requireActual<typeof import("react-native")>(
    "react-native",
  );
  return function MockPlanViewer() {
    return mockReact.createElement(mockView, { testID: "plan-viewer" });
  };
});

describe("Finder screen - Core Navigation & Default State", () => {
  it("shows the first mocked location selected by default", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    expect(screen.getByTestId("finder-screen")).toBeTruthy();
    expect(screen.getByTestId("result-card")).toBeTruthy();
    // LOCATIONS[0] is the initial `selected` state, so its name should
    // appear both in the dropdown trigger and the result card.
    expect(screen.getAllByText(LOCATIONS[0].name).length).toBeGreaterThan(0);
  });

  it("shows a chip only for points of interest mapped on the floor plans, with their count", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    for (const poi of POINTS_OF_INTEREST) {
      const count = FLOOR_POIS.filter(
        (item) => item.type === POI_FILTER_TYPES[poi],
      ).length;
      if (count > 0) {
        expect(screen.getByTestId(`poi-${poi}`)).toHaveTextContent(`${poi} (${count})`);
      } else {
        expect(screen.queryByTestId(`poi-${poi}`)).toBeNull();
      }
    }
    // Restrooms are mapped; the others have no data yet.
    expect(screen.getByTestId("poi-Restrooms")).toBeTruthy();
    expect(screen.queryByTestId("poi-Printers")).toBeNull();
  });

  it("labels the re-center button and has a pin for every building with a floor plan on the map", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    expect(screen.getByTestId("center-map-button")).toHaveTextContent(/Re-center/);
    expect(LOCATIONS.length).toBeGreaterThanOrEqual(29);
    for (const loc of LOCATIONS) {
      expect(screen.getByTestId(`pin-${loc.name}`)).toBeTruthy();
    }
  });

  it("toggles a point of interest checkbox on press", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    const restrooms = screen.getByTestId("poi-Restrooms");
    // No checkbox starts checked, so no checkmark glyph should exist yet.
    expect(screen.queryByText("✓", { includeHiddenElements: true })).toBeNull();

    // Pressing once checks it...
    await fireEvent.press(restrooms);
    expect(screen.getByText("✓")).toBeTruthy();

    // ...and pressing again unchecks it (the toggle is a Set add/remove).
    await fireEvent.press(restrooms);
    expect(screen.queryByText("✓")).toBeNull();
  });

  it("opens the dropdown and selects a different location", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    // Open the location dropdown.
    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    expect(screen.getByTestId("location-dropdown-list")).toBeTruthy();

    // Pick a location other than the default (index 0) to confirm selection
    // actually changes state rather than always matching by coincidence.
    const target = LOCATIONS[3];
    await fireEvent.press(screen.getByTestId(`location-option-${target.name}`));

    // Choosing an option closes the dropdown and updates the selection.
    expect(screen.queryByTestId("location-dropdown-list")).toBeNull();
    expect(screen.getAllByText(target.name).length).toBeGreaterThan(0);
  });

  it("filters buildings as you type in the search box", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    await fireEvent.changeText(screen.getByTestId("location-search-input"), "hall");

    expect(screen.getByTestId("location-option-Hiemenga Hall")).toBeTruthy();
    expect(screen.getByTestId("location-option-DeVries Hall")).toBeTruthy();
    expect(screen.queryByTestId("location-option-Chapel")).toBeNull();

    // Catalog names match too: "University Center" is Spoelhof Center.
    await fireEvent.changeText(
      screen.getByTestId("location-search-input"),
      "university center",
    );
    await fireEvent.press(screen.getByTestId("location-option-Spoelhof Center"));

    expect(screen.queryByTestId("location-dropdown-list")).toBeNull();
    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText("Spoelhof Center")).toBeTruthy();
  });

  it("finds misspelled campus and catalog names in the map dropdown", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    const input = screen.getByTestId("location-search-input");

    await fireEvent.changeText(input, "hekmn libary");
    expect(screen.getByTestId("location-option-Hekman Library")).toBeTruthy();
    expect(screen.queryByTestId("location-option-Chapel")).toBeNull();

    await fireEvent.changeText(input, "universty centar");
    expect(screen.getByTestId("location-option-Spoelhof Center")).toBeTruthy();
    expect(screen.queryByTestId("location-option-Hekman Library")).toBeNull();
  });

  it("shows close Hekman and Hiemenga matches for short and transposed queries", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    const input = screen.getByTestId("location-search-input");

    await fireEvent.changeText(input, "hee");
    expect(screen.getByTestId("location-option-Hekman Library")).toBeTruthy();

    await fireEvent.changeText(input, "heimenga");
    expect(screen.getByTestId("location-option-Hiemenga Hall")).toBeTruthy();
    expect(screen.queryByTestId("location-option-Hekman Library")).toBeNull();
  });

  it("shows fuzzy matches without changing the selected map location", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    await fireEvent.changeText(
      screen.getByTestId("location-search-input"),
      "hiemengaa hall",
    );

    expect(screen.getByTestId("location-option-Hiemenga Hall")).toBeTruthy();
    const resultCard = screen.getByTestId("result-card");
    expect(within(resultCard).getByText("Hekman Library")).toBeTruthy();
  });

  it("selects the top fuzzy result when the search is submitted", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    const input = screen.getByTestId("location-search-input");
    await fireEvent.changeText(input, "hekmn libary");
    await fireEvent(input, "submitEditing");

    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText("Hekman Library")).toBeTruthy();
    expect(screen.queryByTestId("location-dropdown-list")).toBeNull();
  });

  it("allows a fuzzy result to be selected directly", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    await fireEvent.changeText(
      screen.getByTestId("location-search-input"),
      "hiemengaa hall",
    );
    await fireEvent.press(screen.getByTestId("location-option-Hiemenga Hall"));

    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText("Hiemenga Hall")).toBeTruthy();
    expect(screen.queryByTestId("location-dropdown-list")).toBeNull();
  });

  it("keeps the no-match state for a query too distant from any building", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    await fireEvent.changeText(
      screen.getByTestId("location-search-input"),
      "zzzzzzzz",
    );

    expect(screen.getByTestId("location-search-empty")).toBeTruthy();
  });

  it("says when no building matches and picks the first match on submit", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    const input = screen.getByTestId("location-search-input");
    await fireEvent.changeText(input, "zzz");
    expect(screen.getByTestId("location-search-empty")).toBeTruthy();

    await fireEvent.changeText(input, "chap");
    await fireEvent(input, "submitEditing");
    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText("Chapel")).toBeTruthy();
  });

  it("keeps the result card short: floor count, no server status text", async () => {
    await renderRouter("src/app", { initialUrl: "/finder?building=DeVries%20Hall" });

    const card = screen.getByTestId("result-card");
    expect(within(card).queryByText(/loaded from server/)).toBeNull();
    expect(within(card).getByText(/^\d+ floors?$/)).toBeTruthy();
  });
});

describe("Finder screen - Campus Map Rendering & Blueprint", () => {
  it("renders the zoomable map, zoom controls, and Center Quad button", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    expect(screen.getByTestId("campus-map")).toBeTruthy();
    expect(screen.getByTestId("zoom-in")).toBeTruthy();
    expect(screen.getByTestId("zoom-out")).toBeTruthy();
    expect(screen.getByTestId("center-map-button")).toBeTruthy();
  });

  it("supports zooming in, zooming out, and resetting with Center Quad", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    const zoomIn = screen.getByTestId("zoom-in");
    const zoomOut = screen.getByTestId("zoom-out");
    const centerQuad = screen.getByTestId("center-map-button");

    await fireEvent.press(zoomIn);
    await fireEvent.press(zoomOut);
    await fireEvent.press(centerQuad);

    expect(screen.getByTestId("center-map-button")).toBeTruthy();
  });

  it("renders the campus master plan blueprint image", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    const mapImage = screen.getByTestId("campus-map-image");
    expect(mapImage).toBeTruthy();
  });
    
  it("keeps working after the map viewport is measured", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent(screen.getByTestId("campus-map"), "layout", {
      nativeEvent: { layout: { width: 500, height: 700 } },
    });
    await fireEvent.press(screen.getByTestId("zoom-in"));
    await fireEvent.press(screen.getByTestId("pin-Chapel"));

    expect(screen.getAllByText("Chapel").length).toBeGreaterThan(0);
  });
    
  it("renders an interactive pin for every single campus location in LOCATIONS", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    for (const loc of LOCATIONS) {
      const pin = screen.getByTestId(`pin-${loc.name}`);
      expect(pin).toBeTruthy();
      expect(pin.props.accessibilityLabel).toBe(loc.name);
      expect(pin.props.accessibilityRole).toBe("button");
    }
  });

  it("has valid percentage coordinates within 0% to 100% for all locations", () => {
    const percentRegex = /^\d+(\.\d+)?%$/;
    for (const loc of LOCATIONS) {
      expect(loc.top).toMatch(percentRegex);
      expect(loc.left).toMatch(percentRegex);

      const topVal = parseFloat(loc.top);
      const leftVal = parseFloat(loc.left);

      expect(topVal).toBeGreaterThanOrEqual(0);
      expect(topVal).toBeLessThanOrEqual(100);
      expect(leftVal).toBeGreaterThanOrEqual(0);
      expect(leftVal).toBeLessThanOrEqual(100);
    }
  });
});

describe("Finder screen - Pin Tapping & Bidirectional Interaction", () => {
  it("selects a location and updates the result card when its pin dot is tapped on the map", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    // Pick a building other than default index 0
    const target = LOCATIONS.find((l) => l.name === "Science Building")!;
    await fireEvent.press(screen.getByTestId(`pin-${target.name}`));

    // Result card must reflect tapped building
    expect(screen.getByTestId("result-card")).toBeTruthy();
    expect(screen.getAllByText(target.name).length).toBeGreaterThan(0);
  });

  it("displays a floating name badge on the active pin when tapped", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    const target = LOCATIONS.find((l) => l.name === "Chapel")!;
    await fireEvent.press(screen.getByTestId(`pin-${target.name}`));

    // Chapel name should appear in the pin badge as well as the result card
    expect(screen.getAllByText(target.name).length).toBeGreaterThanOrEqual(2);
  });

  it.each(["Commons", "Hoogenboom Center", "Covenant Fine Arts Center"])(
    "sizes the selected pin badge to the full %s name",
    async (name) => {
      await renderRouter("src/app", { initialUrl: "/finder" });

      const target = LOCATIONS.find((l) => l.name === name)!;
      await fireEvent.press(screen.getByTestId(`pin-${target.name}`));

      const badge = screen.getByTestId(`pin-label-${target.name}`);
      const label = within(badge).getByText(target.name);
      await fireEvent(label, "layout", {
        nativeEvent: { layout: { x: 0, y: 0, width: 80, height: 14 } },
      });

      expect(badge).toHaveTextContent(target.name);
      expect(StyleSheet.flatten(badge.props.style).width).toBe(98);
      expect(label.props.numberOfLines).toBe(1);
    },
  );

  it("updates the dropdown trigger text when a pin is tapped on the map", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    const target = LOCATIONS.find((l) => l.name === "Covenant Fine Arts Center")!;
    await fireEvent.press(screen.getByTestId(`pin-${target.name}`));

    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText(target.name)).toBeTruthy();
  });

  it("updates the active pin badge when a location is picked from the dropdown", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("location-dropdown-trigger"));
    const target = LOCATIONS.find((l) => l.name === "Fieldhouse")!;
    await fireEvent.press(screen.getByTestId(`location-option-${target.name}`));

    // Both result card and pin badge display the target building name
    expect(screen.getAllByText(target.name).length).toBeGreaterThanOrEqual(2);
  });
});

describe("Finder screen - Building Floor Plan Access", () => {
  it("shows an Enter Building / View Floor Plan button when Hiemenga Hall is selected", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("pin-Hiemenga Hall"));
    expect(screen.getByTestId("enter-building-button")).toBeTruthy();
    expect(screen.getByText(/View Floor Plan/i)).toBeTruthy();
  });

  it("navigates to room-search when View Floor Plan is pressed", async () => {
    await renderRouter("src/app", { initialUrl: "/finder" });

    await fireEvent.press(screen.getByTestId("pin-Hiemenga Hall"));
    await fireEvent.press(screen.getByTestId("enter-building-button"));

    expect(screen.getByTestId("room-search-screen")).toBeTruthy();
    expect(screen.getByText("Hiemenga Hall")).toBeTruthy();
  });

  it("selects and focuses a building when opened with building query parameter", async () => {
    await renderRouter("src/app", { initialUrl: "/finder?building=Science%20Building" });

    const trigger = screen.getByTestId("location-dropdown-trigger");
    expect(within(trigger).getByText("Science Building")).toBeTruthy();
    expect(screen.getByTestId("result-card")).toBeTruthy();
    expect(screen.getAllByText("Science Building").length).toBeGreaterThan(0);
  });
});

describe("Finder screen - Location Routing Extensibility & Manifest Parity", () => {
  it("ensures every entry in CAMPUS_TO_MANIFEST_BUILDINGS matches a real catalog building in room-search data", () => {
    const catalogBuildingNames = new Set(BUILDINGS.map((b) => b.name));

    for (const manifestName of Object.values(
      CAMPUS_TO_MANIFEST_BUILDINGS,
    )) {
      expect(catalogBuildingNames.has(manifestName)).toBe(true);
    }
  });

  it("ensures every mapped location displays the View Floor Plan button and has at least one floor plan", () => {
    for (const loc of LOCATIONS) {
      const manifestName = CAMPUS_TO_MANIFEST_BUILDINGS[loc.name];
      if (manifestName) {
        const catalogBuilding = BUILDINGS.find((b) => b.name === manifestName);
        expect(catalogBuilding).toBeDefined();
        expect(catalogBuilding!.floors.length).toBeGreaterThan(0);
      }
    }
  });

  it.each([
    ["Science Building", "Science Building"],
    ["Devos Communication Building", "Devos Communication Center"],
    ["Hekman Library", "Hekman Library"],
    ["Chapel", "Chapel"],
    ["Spoelhof Center", "Spoelhof University Center"],
    ["Commons", "Commons"],
  ])(
    "routes to room-search for %s and loads matching manifest building %s",
    async (campusName, expectedManifestName) => {
      await renderRouter("src/app", { initialUrl: "/finder" });

      if (campusName !== "Hekman Library") {
        await fireEvent.press(screen.getByTestId(`pin-${campusName}`));
      }
      expect(screen.getByTestId("enter-building-button")).toBeTruthy();

      await fireEvent.press(screen.getByTestId("enter-building-button"));
      expect(screen.getByTestId("room-search-screen")).toBeTruthy();
      expect(screen.getByText(expectedManifestName)).toBeTruthy();
    },
  );
});
