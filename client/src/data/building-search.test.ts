import { searchBuildings } from "./building-search";

const buildings = [
  { name: "Hekman Library" },
  { name: "Hiemenga Hall" },
  { name: "Covenant Fine Arts Center" },
  { name: "Spoelhof Center" },
];

const aliases = {
  "Spoelhof Center": "Spoelhof University Center",
};

describe("searchBuildings", () => {
  it("returns a new copy of all buildings for an empty query", () => {
    const results = searchBuildings(buildings, "");

    expect(results).toEqual(buildings);
    expect(results).not.toBe(buildings);
  });

  it("returns all buildings for whitespace-only queries", () => {
    expect(searchBuildings(buildings, "   \t ")).toEqual(buildings);
  });

  it("matches case-insensitively", () => {
    expect(searchBuildings(buildings, "hEkMaN")).toEqual([buildings[0]]);
  });

  it("matches punctuation and repeated whitespace as separators", () => {
    expect(searchBuildings(buildings, "fine---arts   center")).toEqual([
      buildings[2],
    ]);
  });

  it("matches accented names by their plain-letter spelling", () => {
    const candidates = [{ name: "DëVries Hall" }];

    expect(searchBuildings(candidates, "devries")).toEqual(candidates);
  });

  it("requires all query words while allowing any order", () => {
    expect(searchBuildings(buildings, "center covenant")).toEqual([
      buildings[2],
    ]);
    expect(searchBuildings(buildings, "covenant science")).toEqual([]);
  });

  it("matches a catalog alias", () => {
    expect(searchBuildings(buildings, "university center", aliases)).toEqual([
      buildings[3],
    ]);
  });

  it("finds a building when a distinctive name has one omitted letter", () => {
    expect(searchBuildings(buildings, "hekmn")).toEqual([buildings[0]]);
  });

  it("finds a building when a distinctive name has a substituted letter", () => {
    expect(searchBuildings(buildings, "hiemanga")).toEqual([buildings[1]]);
  });

  it("finds close name prefixes for a short misspelled query", () => {
    expect(searchBuildings(buildings, "hee")).toEqual([
      buildings[0],
      buildings[1],
    ]);
  });

  it("handles adjacent transposed letters", () => {
    expect(searchBuildings(buildings, "hekmna")).toEqual([buildings[0]]);
  });

  it("finds Hiemenga when the first two letters are transposed", () => {
    expect(searchBuildings(buildings, "heimenga")).toEqual([buildings[1]]);
  });

  it("combines exact and misspelled words in one query", () => {
    expect(searchBuildings(buildings, "hekmn library")).toEqual([buildings[0]]);
  });

  it("fuzzy-matches a misspelled catalog alias", () => {
    expect(searchBuildings(buildings, "universiti centar", aliases)).toEqual([
      buildings[3],
    ]);
  });

  it("keeps literal substring matches ahead of typo-tolerant matches", () => {
    const candidates = [
      { name: "Cenetr Hall" },
      { name: "Covenant Fine Arts Center" },
    ];

    expect(searchBuildings(candidates, "center")).toEqual([
      candidates[1],
      candidates[0],
    ]);
  });

  it("ranks fuzzy results by total edit distance", () => {
    const candidates = [
      { name: "Hiexxnga Hall" },
      { name: "Hiemengaa Hall" },
    ];

    expect(searchBuildings(candidates, "hiemenga")).toEqual([
      candidates[1],
      candidates[0],
    ]);
  });

  it("uses input order to break equal fuzzy-rank ties", () => {
    const candidates = [
      { name: "Hekmnn Library" },
      { name: "Hekmaan Library" },
    ];

    expect(searchBuildings(candidates, "hekman")).toEqual(candidates);
  });

  it("does not fuzzy-match very short words", () => {
    expect(searchBuildings(buildings, "zz")).toEqual([]);
  });

  it("does not fuzzily change numeric room numbers", () => {
    const candidates = [{ name: "Room 211" }, { name: "Room 212" }];

    expect(searchBuildings(candidates, "213")).toEqual([]);
  });

  it("does not return distant misspellings", () => {
    expect(searchBuildings(buildings, "zzzzzzzz")).toEqual([]);
  });

  it("does not mutate the provided building list", () => {
    const input = [...buildings];
    searchBuildings(input, "hekmn");

    expect(input).toEqual(buildings);
  });
});
