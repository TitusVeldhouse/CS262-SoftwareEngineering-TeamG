// Shared mocked campus locations, POI categories, and manifest building mapping.
// Kept in a standalone data module so screens and campus-layout can reference
// them without circular imports.

export const LOCATIONS = [
  { name: "Hekman Library", top: "62.3%", left: "31.2%" },
  { name: "Covenant Fine Arts Center", top: "58.1%", left: "37.4%" },
  { name: "Spoelhof Center", top: "63.3%", left: "24.2%" },
  { name: "Fieldhouse", top: "39.7%", left: "23.8%" },
  { name: "Hiemenga Hall", top: "64.1%", left: "28.3%" },
  { name: "Devos Communication Building", top: "61.8%", left: "46.6%" },
  { name: "Science Building", top: "54.6%", left: "25.7%" },
  { name: "DeVries Hall", top: "55.0%", left: "23.5%" },
  { name: "North Hall", top: "51.8%", left: "26.6%" },
  { name: "Chapel", top: "66.5%", left: "27.4%" },
  { name: "Commons Annex", top: "58.7%", left: "32.5%" },
  { name: "Commons", top: "56.5%", left: "32.8%" },
  // Placed from the building labels printed on the campus drawing.
  { name: "Knollcrest Dining Hall", top: "40.6%", left: "37.1%" },
  { name: "Engineering Building", top: "50.3%", left: "21.8%" },
  { name: "Hoogenboom Center", top: "41.6%", left: "22.4%" },
  { name: "Van Noord Arena", top: "38.5%", left: "27.7%" },
  { name: "Venema Aquatic Center", top: "44.0%", left: "23.7%" },
  { name: "Huizenga Tennis & Track", top: "35.2%", left: "21.5%" },
  { name: "Mail & Print Building", top: "12.4%", left: "31.1%" },
  { name: "Service Building", top: "14.1%", left: "34.3%" },
  { name: "Ravenswood", top: "15.8%", left: "26.2%" },
  { name: "Football Building", top: "22.6%", left: "25.0%" },
  { name: "Soccer Stadium", top: "26.5%", left: "22.1%" },
  { name: "Prince Conference Center", top: "60.9%", left: "50.6%" },
  { name: "Prince Lodging", top: "60.9%", left: "53.8%" },
  { name: "De Wit Manor", top: "71.0%", left: "28.1%" },
  { name: "Raybrook Building", top: "92.1%", left: "28.2%" },
  { name: "Bunker Interpretive Center", top: "16.0%", left: "82.4%" },
  { name: "Gainey Fields Concessions", top: "57.1%", left: "90.1%" },
] as const;

// Maps campus locations to their catalog names in room-search-data.ts / floorplan-manifest.ts
export const CAMPUS_TO_MANIFEST_BUILDINGS: Record<string, string> = {
  "Hekman Library": "Hekman Library",
  "Covenant Fine Arts Center": "Covenant Fine Arts Center",
  "Spoelhof Center": "Spoelhof University Center",
  "Fieldhouse": "Spoelhof Fieldhouse",
  "Hiemenga Hall": "Hiemenga Hall",
  "Devos Communication Building": "Devos Communication Center",
  "Science Building": "Science Building",
  "DeVries Hall": "Devries Hall",
  "North Hall": "North Hall",
  "Chapel": "Chapel",
  "Commons Annex": "Commons Annex",
  "Commons": "Commons",
  "Knollcrest Dining Hall": "Knollcrest Dining Hall",
  "Engineering Building": "Engineering Building",
  "Hoogenboom Center": "Hoogenboom Health & Recreation Center",
  "Van Noord Arena": "Van Noord Arena",
  "Venema Aquatic Center": "Venema Aquatic Center",
  "Huizenga Tennis & Track": "Huizenga Tennis & Track Center",
  "Mail & Print Building": "Mail & Print Building",
  "Service Building": "Service Building",
  "Ravenswood": "Ravenswood",
  "Football Building": "Football Building",
  "Soccer Stadium": "Soccer Stadium",
  "Prince Conference Center": "Prince Conference Center",
  "Prince Lodging": "Prince Lodging",
  "De Wit Manor": "De Wit Manor",
  "Raybrook Building": "Raybrook Building",
  "Bunker Interpretive Center": "Bunker Interpretive Center",
  "Gainey Fields Concessions": "Gainey Fields Concessions Building",
};

export type LocationName = (typeof LOCATIONS)[number]["name"];

// Mocked category filters shown in the horizontal checklist above the campus map.
export const POINTS_OF_INTEREST = [
  "Restrooms",
  "Printers",
  "Water Fountains",
  "Vending Machines",
] as const;

export type PointOfInterest = (typeof POINTS_OF_INTEREST)[number];
