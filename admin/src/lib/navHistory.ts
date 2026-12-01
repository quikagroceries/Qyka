"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// How many admin pages have been visited in this tab since it loaded. A back button only uses the browser's history when
// there is an admin page behind it to return to; opened straight from a link (or a fresh tab), it goes to its parent list.
let visited = 0;
let last: string | null = null;

/** Mount once, in the admin layout: counts page changes as the admin moves around. */
export function useTrackAdminNavigation() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname && pathname !== last) {
      last = pathname;
      visited += 1;
    }
  }, [pathname]);
}

export const canGoBackInAdmin = () => visited > 1;
