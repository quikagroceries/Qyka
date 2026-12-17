"use client";

import { SKIES, setSkyPreview, useSkyPreview, type Sky } from "@/components/marketing/heroSky";

/*
 * For checking the hero at every time of day without waiting for it: a small bar at the foot of the screen that sets
 * the time (Auto is the real Lagos time). Only ever shown while running locally (next dev); the live site never has it.
 */

const LABEL: Record<Sky, string> = { early: "6am", morning: "Morning", afternoon: "Afternoon", golden: "5pm", night: "Night" };

export default function SkyDevSwitch() {
  const preview = useSkyPreview();
  if (process.env.NODE_ENV !== "development") return null;
  const options: (Sky | null)[] = [null, ...SKIES];
  return (
    <div className="fixed bottom-4 left-1/2 z-[70] -translate-x-1/2">
      <div role="group" aria-label="Preview time of day (dev only)" className="flex items-center gap-1 rounded-full bg-[#1A1A1A]/90 p-1 text-xs font-bold text-white shadow-lg backdrop-blur">
        <span className="px-2 text-[0.65rem] uppercase tracking-[0.16em] text-white/50">Dev · time</span>
        {options.map((o) => {
          const on = preview === o;
          return (
            <button
              key={o ?? "auto"}
              type="button"
              onClick={() => setSkyPreview(o)}
              aria-pressed={on}
              className={"rounded-full px-2.5 py-1.5 transition " + (on ? "bg-brand-orange text-[#1A1A1A]" : "text-white/80 hover:bg-white/10")}
            >
              {o ? LABEL[o] : "Auto"}
            </button>
          );
        })}
      </div>
    </div>
  );
}
