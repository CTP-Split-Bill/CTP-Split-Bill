// Guest links use AUTH_URL's origin when it is set: behind the Container Apps
// proxy the request URL carries the container's bind address (0.0.0.0:3000),
// not the public host. Without AUTH_URL (local dev) the request's origin is used.
export function publicUrl(path: string, req: Request): string {
  const configured = process.env.AUTH_URL?.trim();
  let base = req.url;
  if (configured) {
    try { base = new URL(configured).origin; } catch { /* malformed: fall back to the request */ }
  }
  return new URL(path, base).toString();
}
