import type { ReactNode } from "react";
import Link from "next/link";
import BackButton from "@/components/admin/BackButton";

/**
 * The one page header for every admin screen: a breadcrumb line, the title, an optional one-line description, and
 * the page's primary actions on the right. `children` is a summary strip (StatTiles) under a hairline.
 * `icon` is accepted for the older call sites but no longer drawn: admins scan data, they don't need decoration.
 */
export default function AdminPageHeader({
  section,
  title,
  description,
  actions,
  back,
  children,
}: {
  icon?: string;
  section?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A detail page's way back: a Back button above the title (and a link in the breadcrumb). `label` is the list's name. */
  back?: { href: string; label: string };
  /** e.g. a StatTile row summarising the page */
  children?: ReactNode;
}) {
  return (
    <header className="mb-6">
      {back && <BackButton href={back.href} label={back.label.toLowerCase()} />}
      <nav className="mb-2 flex items-center gap-1.5 text-xs text-faint" aria-label="Breadcrumb">
        <span>Admin</span>
        {section && (<><span aria-hidden>/</span><span>{section}</span></>)}
        {back && (
          <>
            <span aria-hidden>/</span>
            <Link href={back.href} className="font-medium text-muted hover:text-ink hover:underline">{back.label}</Link>
          </>
        )}
      </nav>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-ink">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-5">{children}</div>}
    </header>
  );
}
