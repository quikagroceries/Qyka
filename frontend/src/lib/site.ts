// The website's public address, used for search-engine files (sitemap, robots, canonical links).
// Set NEXT_PUBLIC_SITE_URL per environment (the staging site must not claim the real address).
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://qykagroceries.com")
  // The hosting setting still has the old spelling, which broke share previews and the sitemap.
  .replace("quikagroceries.com", "qykagroceries.com")
  .replace(/\/$/, "");
