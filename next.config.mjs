/** @type {import('next').NextConfig} */
const CSP = [
  "default-src 'self'",
  // Next inietta script inline per l'idratazione; 'unsafe-eval' serve in dev.
  // Gli script esterni restano bloccati: solo same-origin.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // `mssql` è usato solo dal worker (e dal ramo SQL Server della sync): non
    // va impacchettato in Next, altrimenti le sue dipendenze dinamiche
    // (tedious/msnodesqlv8) rompono il build.
    serverComponentsExternalPackages: ["@libsql/client", "mssql"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CSP },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // HSTS: il browser ignora l'header su HTTP, quindi non rompe il
          // deploy in LAN; quando l'app è dietro HTTPS impedisce il downgrade.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
