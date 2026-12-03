let csrf = "";
export function setCsrf(value: string) {
  csrf = value;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const form = options.body instanceof FormData;
  const response = await fetch("/api" + path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !form ? { "Content-Type": "application/json" } : {}),
      "X-CSRF-Token": csrf,
      ...options.headers,
    },
  });
  if (!response.ok) {
    const data = await response
      .json()
      .catch(() => ({ message: "Koneksi bermasalah" }));
    throw new ApiError(
      response.status,
      data.message ?? "Permintaan gagal",
      data.retryAfterSeconds,
    );
  }
  return response.json();
}
export const send = (path: string, body: unknown, method = "POST") =>
  api(path, { method, body: JSON.stringify(body) });
export async function download(path: string, filename: string) {
  const response = await fetch("/api" + path, { credentials: "include" });
  if (!response.ok) {
    const data = await response
      .json()
      .catch(() => ({ message: "Koneksi bermasalah" }));
    throw new ApiError(
      response.status,
      data.message ?? "Unduhan gagal",
      data.retryAfterSeconds,
    );
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
