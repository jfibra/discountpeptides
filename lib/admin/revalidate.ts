import "server-only";
import { revalidatePath, updateTag } from "next/cache";
import { CMS_TAGS, type CmsTag } from "@/lib/cms/tags";

/**
 * Expires cached CMS data (and every page built from it) right away, so the
 * next visit shows the change. Call from server actions only.
 */
export function revalidateCms(tags: CmsTag[], paths: string[] = []): void {
  for (const tag of new Set(tags)) updateTag(tag);
  for (const p of new Set(paths)) revalidatePath(p);
}

export { CMS_TAGS };
