function buildCSP(nonce) {
  return [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src https://fonts.gstatic.com",
    "img-src 'self' data:",
    `script-src 'self' 'nonce-${nonce}'`,
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "object-src 'none'",
  ].join("; ");
}

function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

const CANONICAL_HOST = "marianierre.it";
const REDIRECT_HOSTS = new Set(["marianierre.com", "www.marianierre.com", "www.marianierre.it"]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (REDIRECT_HOSTS.has(url.hostname)) {
      url.hostname = CANONICAL_HOST;
      return Response.redirect(url.toString(), 301);
    }

    // Drop conditional headers so we always get a full body back to inject
    // into, instead of a 304 that skips the injection entirely.
    const assetHeaders = new Headers(request.headers);
    assetHeaders.delete("if-none-match");
    assetHeaders.delete("if-modified-since");
    const assetRequest = new Request(request.url, { method: request.method, headers: assetHeaders });

    const assetResponse = await env.ASSETS.fetch(assetRequest);
    const contentType = assetResponse.headers.get("content-type") || "";
    const nonce = makeNonce();
    const headers = new Headers(assetResponse.headers);
    let body = assetResponse.body;

    if (contentType.includes("text/html")) {
      const country = (request.cf && request.cf.country) || "";
      const script = `<script nonce="${nonce}">window.__visitorCountry=${JSON.stringify(country)};</script>`;
      body = (await assetResponse.text()).replace("</head>", script + "</head>");
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.delete("etag");
      headers.set("Cache-Control", "no-store");
    }

    headers.set("Content-Security-Policy", buildCSP(nonce));
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

    return new Response(body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  },
};
