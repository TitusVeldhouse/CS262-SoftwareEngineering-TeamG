// Points of interest (restrooms, printers, ...) placed on individual floor plans.
//
// Outlines are polygon corners in the source floor-plan PNG's pixels (the same
// space as FLOOR_PLANS width/height in floorplan-manifest.ts), so they line up
// with the image at every zoom level. Measure them on the generated PNG in
// assets/floorplans/, not on the original PDF.
//
// Restrooms come from restrooms.generated.ts, made by
// `npm run find:restrooms` (scripts/find-restrooms.mjs). To fix one it got
// wrong, add its id to HIDDEN_POI_IDS, and optionally add a corrected entry
// (same or new id) to MANUAL_POIS. Run `npm run find:restrooms -- --review` to
// get PNGs in client/.restroom-review/ with every outline drawn on its plan.

import type { PointOfInterest } from "./campus-places";
import { GENERATED_RESTROOMS } from "./restrooms.generated";

export type MapPoint = readonly [number, number];

export type PoiType = "restroom" | "printer" | "water_fountain" | "vending";

export type RestroomGender = "men" | "women" | "all-gender";

export type FloorPoi = {
  /** Unique id, e.g. "DH-138" */
  id: string;
  /** Building name as written in floorplan-manifest.ts, e.g. "Devries Hall" */
  building: string;
  /** Floor label as written in floorplan-manifest.ts, e.g. "Level 1" */
  floor: string;
  type: PoiType;
  /** Shown to the user, e.g. "Men 138" */
  label: string;
  /** Restrooms only */
  gender?: RestroomGender;
  /** Room outline in source-PNG pixels */
  outline: readonly MapPoint[];
};

// Maps the filter chips on the campus map to POI types.
export const POI_FILTER_TYPES: Record<PointOfInterest, PoiType> = {
  Restrooms: "restroom",
  Printers: "printer",
  "Water Fountains": "water_fountain",
  "Vending Machines": "vending",
};

// Generated restrooms that were checked and found wrong: the outline spills
// into neighbouring rooms, or the room is private (inside a dressing room or
// suite). Add a corrected copy to MANUAL_POIS to bring one back.
export const HIDDEN_POI_IDS: ReadonlySet<string> = new Set([
  "COMMONS-ANNEX-LEVEL-2-MEN-219", // covers the women's room and office 218 too
  "COVENANT-FINE-ARTS-CENTER-LEVEL-1-RESTROOM-117A", // inside men's dressing room
  "COVENANT-FINE-ARTS-CENTER-LEVEL-1-RESTROOM-119A", // inside women's dressing room
  "DC-AND-BU-LEVEL-0-RESTROOM-B044", // covers the whole green-room suite
  "DC-AND-BU-LEVEL-0-RESTROOM-B046", // covers the whole green-room suite
  "HOOGENBOOM-HEALTH-RECREATION-CENTER-LEVEL-2-RESTROOM-261", // inside lab 261
  "PRINCE-CONFERENCE-CENTER-LEVEL-1-RESTROOM-130C", // covers storage 130
  "SCIENCE-BUILDING-LEVEL-1-MEN-104", // spills into classrooms
  "SOCCER-STADIUM-LEVEL-1-MEN-100", // spills along the locker/shower row
  "SPOELHOF-UNIVERSITY-CENTER-LEVEL-1-MEN-164", // spills into costume shop
  "SPOELHOF-UNIVERSITY-CENTER-LEVEL-2-MEN-271", // spills into offices
  "SPOELHOF-UNIVERSITY-CENTER-LEVEL-3-MEN-362A", // covers office 361F
  "VAN-NOORD-ARENA-LEVEL-2-MEN-210", // spills into corridor
  "VAN-NOORD-ARENA-LEVEL-2-WOMEN-233", // spills into corridor
]);

// Hand-made entries. One with the same id as a generated entry replaces it.
export const MANUAL_POIS: readonly FloorPoi[] = [];

const manualIds = new Set(MANUAL_POIS.map((poi) => poi.id));

export const FLOOR_POIS: readonly FloorPoi[] = [
  ...GENERATED_RESTROOMS.filter(
    (poi) => !HIDDEN_POI_IDS.has(poi.id) && !manualIds.has(poi.id),
  ),
  ...MANUAL_POIS,
];

const byLabel = (a: FloorPoi, b: FloorPoi) =>
  a.label.localeCompare(b.label, undefined, { numeric: true });

/** POIs on one floor, optionally only of one type, sorted by label. */
export function getPoisOnFloor(
  building: string,
  floor: string,
  type?: PoiType,
): FloorPoi[] {
  return FLOOR_POIS.filter(
    (poi) =>
      poi.building === building &&
      poi.floor === floor &&
      (type === undefined || poi.type === type),
  ).sort(byLabel);
}

/** POIs in a building across all floors, optionally only of one type. */
export function getPoisInBuilding(building: string, type?: PoiType): FloorPoi[] {
  return FLOOR_POIS.filter(
    (poi) =>
      poi.building === building && (type === undefined || poi.type === type),
  );
}

/** Accepts "restroom" or a chip name like "Restrooms"; returns null otherwise. */
export function parsePoiType(value?: string | null): PoiType | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  for (const [chip, type] of Object.entries(POI_FILTER_TYPES)) {
    if (lower === type || lower === chip.toLowerCase()) return type;
  }
  return null;
}

// Fill/stroke colors for highlights, chosen to stand out against the black
// and white plans while keeping the room label readable.
export const POI_COLORS: Record<string, { fill: string; stroke: string }> = {
  men: { fill: "#2F7DE1", stroke: "#1B5FB8" },
  women: { fill: "#D6338A", stroke: "#A8226A" },
  "all-gender": { fill: "#8A4FD8", stroke: "#6A35B0" },
  default: { fill: "#1E9E6A", stroke: "#157A51" },
};

export function getPoiColors(poi: FloorPoi) {
  return POI_COLORS[poi.gender ?? "default"] ?? POI_COLORS.default;
}
