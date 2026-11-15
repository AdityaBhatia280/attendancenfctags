import { afterEach, it, expect, vi } from "vitest";
import { api, ApiError, setCsrf } from "../src/api";
afterEach(() => vi.unstubAllGlobals());
it("reports offline submissions as unrecorded without inventing a receipt", async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError("Network unavailable"));
  vi.stubGlobal("fetch", fetch);
  const result = api("/attendance/check-in", {}, "same-pending-request-id");
  await expect(result).rejects.toMatchObject({ code: "NETWORK", status: 0 });
  expect(fetch).toHaveBeenCalledTimes(1);
});
it("keeps the provided idempotency key on a server-failure retry and only returns committed responses", async () => {
  setCsrf("test-csrf");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "SERVICE_UNAVAILABLE", message: "Retry safely" },
        }),
        { status: 503 },
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          action: "check-in",
          session: { id: "committed-session" },
        }),
        { status: 200 },
      ),
    );
  vi.stubGlobal("fetch", fetch);
  await expect(
    api("/attendance/check-in", {}, "retained-key-7503"),
  ).rejects.toBeInstanceOf(ApiError);
  expect(
    await api("/attendance/check-in", {}, "retained-key-7503"),
  ).toMatchObject({ session: { id: "committed-session" } });
  const options = fetch.mock.calls.map((call) => call[1]);
  expect(options[0].headers["idempotency-key"]).toBe(
    options[1].headers["idempotency-key"],
  );
  expect(options[0].headers["x-csrf-token"]).toBe("test-csrf");
  expect(options[0].credentials).toBe("same-origin");
});
