// Public routing identifier of the dedicated Farm production compute.
export const farmEndpoint = "ep-quiet-river-bgonps2q.c-9.eu-central-1.aws.neon.tech";

// Direct connections preserve the search path used by the sign-in throttle.
export function farmNeonTarget(url: URL) {
  const values = {
    schema: "farm", sslmode: "require", sslaccept: "strict",
    connection_limit: "2", connect_timeout: "15",
  };
  return url.protocol === "postgresql:" && url.hostname === farmEndpoint &&
    (!url.port || url.port === "5432") && url.pathname === "/neondb" &&
    url.username === "farm_app" && !!url.password && !url.hash &&
    url.searchParams.size === Object.keys(values).length &&
    Object.entries(values).every(([key, value]) => url.searchParams.get(key) === value);
}
