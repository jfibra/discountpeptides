import { NextResponse } from "next/server";
import { getVendorSales } from "@/lib/cms/site-data";

/**
 * Vendor-run sales for public/member-sales.js: Supabase sales banners when the
 * CMS is on, otherwise data/vendor_sales.json. Public data; no membership.
 */
export async function GET() {
  const vendor_sales = await getVendorSales();
  return NextResponse.json(
    { member: false, vendor_sales },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } }
  );
}
