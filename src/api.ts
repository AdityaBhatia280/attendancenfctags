export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}
let csrf = "";
export function setCsrf(value: string) {
  csrf = value;
}
export async function api<T = any>(
  path: string,
  body?: unknown,
  key?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      headers:
        body === undefined
          ? {}
          : {
              "Content-Type": "application/json",
              "x-csrf-token": csrf,
              "idempotency-key": key || crypto.randomUUID(),
            },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      "NETWORK",
      "Not recorded — reconnect and try again. Keep this form open to safely retry.",
      0,
    );
  }
  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "NETWORK",
      "Confirmation could not be read. Keep this form open and retry with the same request ID.",
      0,
    );
  }
  if (!response.ok)
    throw new ApiError(
      data.error?.code || "ERROR",
      data.error?.message || "Request failed.",
      response.status,
      data.error?.fields || {},
    );
  return data;
}
