// The app's data addresses (/app/onchain, /app/live, /app/insights) answer
// the app's own requests with JSON. A person who opens one in the address bar
// should land in the app, not on a page of raw JSON.
//
// Browsers send fetch metadata (Sec-Fetch-Mode) only to secure origins. Over
// plain HTTP a page load is told apart by asking for HTML first; the app's
// own requests ask for anything.
export function navigationRedirect(request) {
  const headers = request.headers;
  const mode = headers.get("sec-fetch-mode");
  const navigating = mode
    ? mode === "navigate"
    : /^text\/html\b/i.test(headers.get("accept") || "");
  if (!navigating) return null;
  return new Response(null, {
    status: 303,
    headers: { Location: "/app/individual", "Cache-Control": "no-store" },
  });
}
