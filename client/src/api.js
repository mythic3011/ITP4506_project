let csrf = "";

export function setCsrf(value) {
  csrf = value || "";
}

export async function api(path, { method = "GET", body } = {}) {
  const headers = { accept: "application/json" };
  const init = { method, credentials: "include", headers };
  if (body) {
    headers["content-type"] = "application/json";
    headers["x-csrf"] = csrf;
    init.body = JSON.stringify({ ...body, csrf });
  }
  const response = await fetch(path, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "The desk refused the request");
  return data;
}
