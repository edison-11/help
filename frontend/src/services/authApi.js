const apiBaseUrl = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export class AuthApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
}

async function request(route, { method = "GET", body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${apiBaseUrl}/api${route}`, {
      method,
      credentials: "same-origin",
      signal,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new AuthApiError("Could not connect to the workspace. Please try again.");
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new AuthApiError(
      data?.error || "The workspace could not complete this request.",
      response.status,
    );
  }
  return data;
}

export const authApi = {
  login: (body) => request("/auth/login", { method: "POST", body }),
  me: (options) => request("/auth/me", options),
  logout: () => request("/auth/logout", { method: "POST" }),
};
