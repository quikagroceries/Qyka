import type { MetadataRoute } from "next";

// The admin portal is never crawled.
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
