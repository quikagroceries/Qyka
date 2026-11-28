import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = SITE_URL;

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin",
          "/admin/*",
          "/agent",
          "/agent/*",
          "/orders",
          "/orders/*",
          "/track",
          "/track/*",
          "/messages",
          "/messages/*",
          "/wallet",
          "/settings",
          "/setup",
          "/api/*",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
