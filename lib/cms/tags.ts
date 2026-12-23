/** Cache tags for CMS data. Admin actions expire the tag of what they changed. */
export const CMS_TAGS = {
  catalog: "cms:catalog", // categories, compounds, size notes, vendors, offers, sales
  copy: "cms:copy",
  seo: "cms:seo",
  redirects: "cms:redirects",
  reviews: "cms:reviews", // approved vendor reviews (/api/get-reviews)
} as const;

export type CmsTag = (typeof CMS_TAGS)[keyof typeof CMS_TAGS];

/** Backstop refresh for edits made outside the admin (e.g. straight in Supabase). */
export const CMS_REVALIDATE_SECONDS = 3600;
