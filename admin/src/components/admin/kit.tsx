import type { ReactNode } from "react";

/** A titled block of a page: white, hairline border, small radius. The one container every admin page is built from. */
export function Panel({
  title,
  description,
  actions,
  children,
  flush = false,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** No inner padding, for tables and lists that run edge to edge. */
  flush?: boolean;
  className?: string;
}) {
  return (
    <section className={"rounded-xl border border-line bg-surface " + className}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-5"}>{children}</div>
    </section>
  );
}

/** Label/value pairs in a tidy grid. Empty values read "Not given" so a gap in a form is obvious at a glance. */
export function Fields({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 | 3 }) {
  const grid = cols === 1 ? "" : cols === 3 ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2";
  return <dl className={"grid gap-x-8 gap-y-4 " + grid}>{children}</dl>;
}

export function Field({ label, value, phone, mono, wide }: { label: string; value?: ReactNode; phone?: boolean; mono?: boolean; wide?: boolean }) {
  const empty = value === undefined || value === null || value === "";
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</dt>
      <dd className={"mt-1 break-words text-sm " + (mono ? "font-mono " : "")}>
        {empty ? (
          <span className="text-faint">Not given</span>
        ) : phone ? (
          <a href={`tel:${String(value).replace(/\s/g, "")}`} className="font-medium text-brand-orange-dark hover:underline">{value}</a>
        ) : (
          <span className="font-medium text-ink">{value}</span>
        )}
      </dd>
    </div>
  );
}

const TONES = {
  neutral: "bg-sunken text-muted ring-line-strong/60",
  brand: "bg-brand-orange/15 text-brand-orange-dark ring-brand-orange/30",
  success: "bg-brand-green/10 text-brand-green-dark ring-brand-green/30",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
};

export function Pill({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={"inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset " + TONES[tone]}>
      {children}
    </span>
  );
}

/** The standard table shell: sticky-looking header row, hairline rows, hover state, horizontal scroll on narrow screens. */
export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead>
          <tr className="border-b border-line bg-surface-2 text-[11px] uppercase tracking-wide text-faint">
            {head.map((h, i) => (
              <th key={i} className="px-5 py-2.5 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/** A flat tab row that filters in place: underline on the current one, optional counts. */
export function Tabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string; count?: number | null }[];
  value: T;
  onChange: (k: T) => void;
}) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            role="tab"
            aria-selected={on}
            type="button"
            onClick={() => onChange(o.key)}
            className={
              "-mb-px flex items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm transition-colors " +
              (on ? "border-brand-orange font-semibold text-ink" : "border-transparent text-muted hover:text-ink")
            }
          >
            {o.label}
            {o.count != null && (
              <span className={"rounded-full px-1.5 text-[11px] font-semibold leading-5 " + (on ? "bg-brand-orange/20 text-brand-orange-dark" : "bg-sunken text-muted")}>{o.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Notice({ tone = "danger", children }: { tone?: "danger" | "success" | "info"; children: ReactNode }) {
  const t = { danger: "border-red-200 bg-red-50 text-red-700", success: "border-brand-green/30 bg-brand-green/10 text-brand-green-dark", info: "border-line bg-surface-2 text-muted" }[tone];
  return <p role={tone === "danger" ? "alert" : "status"} className={"rounded-lg border px-4 py-2.5 text-sm " + t}>{children}</p>;
}
