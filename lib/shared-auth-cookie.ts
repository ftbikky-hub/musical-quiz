export const SHARED_SESSION_COOKIE = "theatre-shared-session";
export function safeReturn(value: unknown) {
  if (typeof value!=="string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/u.test(value)) return "/theater-log";
  return value;
}
