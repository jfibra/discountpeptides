"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ base, isOwner }: { base: string; isOwner: boolean }) {
  const path = usePathname();
  const items: ([string, string] | null)[] = [
    ["", "Dashboard"],
    ["/compounds", "Compounds"],
    ["/offers", "Offers"],
    ["/vendors", "Vendors"],
    ["/categories", "Categories"],
    ["/sales", "Sales banners"],
    null,
    ["/copy", "Site copy"],
    ["/seo", "SEO"],
    ["/redirects", "Redirects"],
    ["/media", "Media"],
    null,
    ["/reviews", "Reviews"],
    ...(isOwner ? [["/subscribers", "Subscribers"] as [string, string]] : []),
    ["/clicks", "Clicks"],
    null,
    ...(isOwner ? [["/admins", "Admins"] as [string, string]] : []),
    ["/audit", "Audit log"],
    ["/account", "My account"],
  ];
  return (
    <nav className="a-nav" aria-label="Admin">
      {items.map((it, i) =>
        it ? (
          <Link
            key={it[0] || "home"}
            href={`${base}${it[0]}`}
            prefetch={false}
            aria-current={(it[0] === "" ? path === base : path === `${base}${it[0]}` || path.startsWith(`${base}${it[0]}/`)) ? "page" : undefined}
          >
            {it[1]}
          </Link>
        ) : (
          <span key={`sep${i}`} className="a-nav-sep" aria-hidden="true" />
        )
      )}
    </nav>
  );
}
