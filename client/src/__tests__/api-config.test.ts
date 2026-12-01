import {
  API_PORT,
  METRO_PORT,
  hostFromHostUri,
  normalizeBaseUrl,
  portFromHostUri,
  resolveApiBaseUrl,
} from "../config/api";

describe("API base URL resolution", () => {
  it("uses EXPO_PUBLIC_API_URL first, on every platform", () => {
    for (const platformOs of ["web", "ios", "android"]) {
      expect(
        resolveApiBaseUrl({
          envUrl: "https://abc123.ngrok-free.app/",
          platformOs,
          hostUri: "192.168.1.20:8081",
        }),
      ).toEqual({ url: "https://abc123.ngrok-free.app", source: "env" });
    }
  });

  it("ignores a blank EXPO_PUBLIC_API_URL", () => {
    expect(
      resolveApiBaseUrl({ envUrl: "   ", platformOs: "ios", hostUri: "192.168.1.20:8081" }).source,
    ).toBe("metro-proxy");
  });

  it("uses the page's host on web", () => {
    expect(resolveApiBaseUrl({ platformOs: "web", webHostname: "localhost" })).toEqual({
      url: `http://localhost:${API_PORT}`,
      source: "web",
    });
    expect(resolveApiBaseUrl({ platformOs: "web" }).url).toBe(`http://localhost:${API_PORT}`);
  });

  it("uses Expo Go's Metro origin for native API calls", () => {
    expect(resolveApiBaseUrl({ platformOs: "ios", hostUri: "192.168.1.20:8081" })).toEqual({
      url: `http://192.168.1.20:${METRO_PORT}`,
      source: "metro-proxy",
    });
    expect(resolveApiBaseUrl({ platformOs: "android", hostUri: "10.0.0.5:8081" }).url).toBe(
      `http://10.0.0.5:${METRO_PORT}`,
    );
    expect(resolveApiBaseUrl({ platformOs: "ios", hostUri: "10.0.0.5:8082" }).url).toBe(
      "http://10.0.0.5:8082",
    );
    expect(resolveApiBaseUrl({ platformOs: "ios", hostUri: "my-laptop.local:8081" }).url).toBe(
      `http://my-laptop.local:${METRO_PORT}`,
    );
  });

  it("maps localhost to 10.0.2.2 on the Android emulator and keeps it on iOS", () => {
    expect(resolveApiBaseUrl({ platformOs: "android", hostUri: "localhost:8081" })).toEqual({
      url: `http://10.0.2.2:${METRO_PORT}`,
      source: "android-emulator-fallback",
    });
    expect(resolveApiBaseUrl({ platformOs: "ios", hostUri: "127.0.0.1:8081" })).toEqual({
      url: `http://localhost:${METRO_PORT}`,
      source: "localhost-fallback",
    });
  });

  it("warns in tunnel mode, where the laptop address cannot be detected", () => {
    const result = resolveApiBaseUrl({
      platformOs: "ios",
      hostUri: "abc-anonymous-8081.exp.direct",
    });
    expect(result.url).toBe(`http://localhost:${METRO_PORT}`);
    expect(result.warning).toMatch(/EXPO_PUBLIC_API_URL/);
  });

  it("falls back with a warning when there is no Expo host", () => {
    const result = resolveApiBaseUrl({ platformOs: "android", hostUri: null });
    expect(result.url).toBe(`http://10.0.2.2:${METRO_PORT}`);
    expect(result.warning).toMatch(/EXPO_PUBLIC_API_URL/);
  });

  it("normalizes URLs and parses Expo host strings", () => {
    expect(normalizeBaseUrl(" http://example.com/api/v1/ ")).toBe("http://example.com");
    expect(hostFromHostUri("exp://192.168.1.20:8081/--/path")).toBe("192.168.1.20");
    expect(portFromHostUri("exp://192.168.1.20:8082/--/path")).toBe(8082);
    expect(portFromHostUri(null)).toBe(METRO_PORT);
    expect(hostFromHostUri("")).toBeNull();
  });
});
