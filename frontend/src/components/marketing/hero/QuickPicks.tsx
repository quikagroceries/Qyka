"use client";

import { useT } from "@/lib/locale";
import { QUICK_ITEMS } from "@/components/marketing/hero/quickItems";
import { parseLine, type ListItem } from "@/components/marketing/hero/listHelpers";

export default function QuickPicks({ added, onPick }: { added: ListItem[]; onPick: (line: string) => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 px-1 pb-0.5 pt-3.5 sm:gap-2.5">
      <span className="text-sm font-medium text-ink/60 sm:text-[0.95rem]">{t.hero.tapToAdd}</span>
      {QUICK_ITEMS.slice(0, 5).map((q) => {
        const name = parseLine(q.add).name;
        const qty = added.find((i) => i.name === name)?.qty ?? 0;
        return (
          <button
            key={q.label}
            type="button"
            onClick={() => onPick(q.add)}
            className={
              "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-4 text-sm font-semibold text-ink transition active:scale-95 sm:text-[0.95rem] " +
              (qty ? "border-[#D9702F] bg-[#FBE7D5]" : "border-[#E6D3C0] bg-[#FBF7F1] hover:border-[#C9A88A] hover:bg-[#FBE7D5]")
            }
          >
            <span aria-hidden className="font-bold text-[#D9702F]">+</span>
            {q.label}
            {qty > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-xs font-extrabold tabular-nums">{qty}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
