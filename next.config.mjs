// CONTEXT is a Netlify build variable. Only inline a non-secret deployment marker.
const netlify = process.env.NETLIFY === "true";
const production = netlify && process.env.CONTEXT === "production" &&
  !process.env.NETLIFY_PREVIEW_SERVER && !process.env.NETLIFY_DEV;
export default {
  env: { FARM_BUILD_TARGET: netlify ? (production ? "netlify-production" : "blocked") : "standard" },
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    "/*": ["./prisma/supabase-ca.crt", "./node_modules/.prisma/client/*.so.node"],
    "/api/**/*": ["./prisma/supabase-ca.crt", "./node_modules/.prisma/client/*.so.node"],
    "/api/farm": ["./prisma/supabase-ca.crt", "./node_modules/.prisma/client/*.so.node", "./public/logo.png", "./node_modules/pdfkit/js/data/**/*"],
  },
  devIndicators: false,
  serverExternalPackages: ["pdfkit", "exceljs"],
  experimental: { cpus: 2 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value:
              "base-uri 'self'; form-action 'self'; frame-ancestors 'self'; object-src 'none'",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
