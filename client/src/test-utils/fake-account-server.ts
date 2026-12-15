// A small in-memory stand-in for the server's account and favorites endpoints,
// for tests that sign up, log in and sync favorites. Install it as globalThis.fetch.
// Every other request (buildings, search, ...) fails like an offline network.

import type { FavoritePlace } from "../data/favorites";

type Account = {
  password: string;
  user: { id: string; email: string; created_at: string };
  profile: {
    id: string;
    display_name: string;
    settings: Record<string, unknown>;
    is_admin: boolean;
  };
  favorites: FavoritePlace[];
};

function respond(status: number, body: unknown) {
  const text = JSON.stringify(body);
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => body,
  } as unknown as Response);
}

function mergeFavorites(
  incoming: readonly FavoritePlace[] = [],
  existing: readonly FavoritePlace[] = [],
): FavoritePlace[] {
  const seen = new Set<string>();
  return [...incoming, ...existing].filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function createFakeAccountServer() {
  const accounts = new Map<string, Account>();
  const sessions = new Map<string, string>(); // token -> email
  let nextToken = 1;

  const issue = (account: Account) => {
    const token = `test-token-${nextToken++}`;
    sessions.set(token, account.user.email);
    return {
      token,
      user: account.user,
      profile: account.profile,
      favorites: account.favorites,
      rows: [],
    };
  };

  const fetchMock = jest.fn(
    async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      const method = (init.method ?? "GET").toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : {};
      const headers = (init.headers ?? {}) as Record<string, string>;
      const token = headers.Authorization?.replace(/^Bearer /, "");
      const account = token ? accounts.get(sessions.get(token) ?? "") : undefined;
      const path = url.replace(/^.*\/api\/v1/, "");

      if (path === "/auth/register" && method === "POST") {
        const email = String(body.email ?? "").trim().toLowerCase();
        if (accounts.has(email)) {
          return respond(409, { error: "An account with this email already exists" });
        }
        const created: Account = {
          password: body.password,
          user: { id: `user-${accounts.size + 1}`, email, created_at: new Date().toISOString() },
          profile: {
            id: `user-${accounts.size + 1}`,
            display_name: body.displayName || email.split("@")[0],
            settings: {},
            is_admin: false,
          },
          favorites: [...(body.guestFavorites ?? [])],
        };
        accounts.set(email, created);
        return respond(201, issue(created));
      }

      if (path === "/auth/login" && method === "POST") {
        const found = accounts.get(String(body.email ?? "").trim().toLowerCase());
        if (!found || found.password !== body.password) {
          return respond(401, { error: "Invalid email or password" });
        }
        found.favorites = mergeFavorites(body.guestFavorites, found.favorites);
        return respond(200, issue(found));
      }

      if (path === "/auth/logout" && method === "POST") {
        if (token) sessions.delete(token);
        return respond(200, { ok: true });
      }

      if (path === "/auth/me" || path.startsWith("/favorites")) {
        if (!account) return respond(401, { error: "Not signed in" });
        if (path === "/auth/me") {
          return respond(200, { user: account.user, profile: account.profile });
        }
        if (method === "PUT") account.favorites = [...(body.favorites ?? [])];
        if (method === "DELETE") account.favorites = [];
        return respond(200, { favorites: account.favorites, rows: [] });
      }

      throw new TypeError("Network request failed");
    },
  );

  return { fetch: fetchMock, accounts };
}
