import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import {
  classifyAuthFailure,
  clearBrowserAuthNavigationCache,
  verifyBrowserUser,
  verifyBrowserUserForNavigation,
} from "./auth-failure";

const verifiedUser = { id: "test-user" } as User;

describe("classifyAuthFailure", () => {
  it.each([
    { status: 401 },
    { status: 403 },
    { code: "session_not_found" },
    { code: "invalid_refresh_token", status: 400 },
    { code: "bad_jwt", status: 400 },
    { name: "AuthSessionMissingError", status: 400 },
  ])("recognizes an invalid or absent session (%j)", (error) => {
    expect(classifyAuthFailure(error)).toBe("unauthenticated");
  });

  it.each([
    { status: 500 },
    { status: 503 },
    { status: 429 },
    { status: 0, name: "AuthRetryableFetchError" },
    new TypeError("Failed to fetch"),
    null,
  ])("treats temporary or unrecognized failure as retryable (%j)", (error) => {
    expect(classifyAuthFailure(error)).toBe("temporarily_unavailable");
  });
});

describe("verifyBrowserUser", () => {
  it("allows access only after a verified getUser result", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: verifiedUser },
        error: null,
      })),
    ).toEqual({ kind: "authenticated", user: verifiedUser });
  });

  it("routes truly missing sessions to login", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: null },
        error: null,
      })),
    ).toEqual({ kind: "unauthenticated" });
  });

  it("routes invalid or revoked sessions to login", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: null },
        error: { status: 401, code: "invalid_jwt" },
      })),
    ).toEqual({ kind: "unauthenticated" });
  });

  it("does not treat a network error as logout", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: null },
        error: { name: "AuthRetryableFetchError", status: 0 },
      })),
    ).toEqual({ kind: "temporarily_unavailable" });
  });

  it("does not treat server 5xx as logout", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: null },
        error: { status: 503 },
      })),
    ).toEqual({ kind: "temporarily_unavailable" });
  });

  it("does not treat a thrown network exception as logout", async () => {
    expect(
      await verifyBrowserUser(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).toEqual({ kind: "temporarily_unavailable" });
  });

  it("never grants access if an error is returned alongside a user", async () => {
    expect(
      await verifyBrowserUser(async () => ({
        data: { user: verifiedUser },
        error: { status: 503 },
      })),
    ).toEqual({ kind: "temporarily_unavailable" });
  });
});

describe("short-lived navigation verification", () => {
  afterEach(() => {
    clearBrowserAuthNavigationCache();
    vi.useRealTimers();
  });

  it("reuses a recently server-verified user during fast panel switches", async () => {
    clearBrowserAuthNavigationCache();
    const getUser = vi.fn(async () => ({ data: { user: verifiedUser }, error: null }));
    expect((await verifyBrowserUserForNavigation(getUser)).kind).toBe("authenticated");
    expect((await verifyBrowserUserForNavigation(getUser)).kind).toBe("authenticated");
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it("invalidates cached identity after sign-in or sign-out", async () => {
    clearBrowserAuthNavigationCache();
    const getUser = vi.fn(async () => ({ data: { user: verifiedUser }, error: null }));
    await verifyBrowserUserForNavigation(getUser);
    clearBrowserAuthNavigationCache();
    await verifyBrowserUserForNavigation(getUser);
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("never caches a temporary auth outage as a valid identity", async () => {
    clearBrowserAuthNavigationCache();
    const getUser = vi.fn(async () => ({
      data: { user: null },
      error: { status: 503, message: "temporarily unavailable" },
    }));
    expect((await verifyBrowserUserForNavigation(getUser)).kind).toBe("temporarily_unavailable");
    expect((await verifyBrowserUserForNavigation(getUser)).kind).toBe("temporarily_unavailable");
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("expires its microcache rather than extending sessions indefinitely", async () => {
    vi.useFakeTimers();
    clearBrowserAuthNavigationCache();
    const getUser = vi.fn(async () => ({ data: { user: verifiedUser }, error: null }));
    await verifyBrowserUserForNavigation(getUser);
    await vi.advanceTimersByTimeAsync(12_001);
    await verifyBrowserUserForNavigation(getUser);
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});
