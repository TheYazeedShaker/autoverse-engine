// The admin is staff-only and handles sessions: no page is cached anywhere, it can't be framed, it
// is only ever reached over HTTPS (the session cookies are Secure), and no address (an emailed
// link's code included) leaks to another site in a Referer. The Content-Security-Policy is set per
// request by the proxy, because its script nonce changes on every page (lib/csp.ts).
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

// Everything but a car's small picture, which only the person's own browser may keep, for an hour: its
// route says so itself (app/catalogue/picture/route.ts), and a header set here would win over it.
const NOT_KEPT = "/((?!catalogue/picture$).*)";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@autoverse/ui", "@autoverse/tokens", "@autoverse/types"],
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: NOT_KEPT, headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
