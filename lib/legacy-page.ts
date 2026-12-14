import fs from "node:fs";
import path from "node:path";

export interface ExtractedPage {
  styles: string;
  bodyHtml: string;
  inlineScripts: string[];
  externalScripts: string[];
}

const pageCache = new Map<string, ExtractedPage>();

export function extractLegacyPage(templateName: string): ExtractedPage {
  const cached = pageCache.get(templateName);
  if (cached) return cached;

  const fullPath = path.join(process.cwd(), "templates", templateName);
  const raw = fs.readFileSync(fullPath, "utf8");

  // Extract inline <style> blocks from <head>
  const headMatch = raw.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const head = headMatch ? headMatch[1] : "";
  const styles = [...head.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join("\n");

  // Extract <body> inner HTML
  const bodyMatch = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let body = bodyMatch ? bodyMatch[1] : "";

  const inlineScripts: string[] = [];
  const externalScripts: string[] = [];

  // Pull out <script> tags from body in exact execution order
  body = body.replace(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
    (_full, attrs: string, code: string) => {
      const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
      if (srcMatch) {
        const src = srcMatch[1];
        // ga-consent.js is loaded globally in app/layout.tsx
        if (!src.includes("ga-consent.js")) {
          externalScripts.push(src);
        }
        return "";
      }
      const trimmed = code.trim();
      if (trimmed) inlineScripts.push(trimmed);
      return "";
    }
  );

  // Normalize any legacy .html links to Next.js App Router clean URLs
  body = body
    .replace(/href="index\.html"/g, 'href="/"')
    .replace(/href="about\.html"/g, 'href="/about"')
    .replace(/href="suppliers\.html"/g, 'href="/suppliers"')
    .replace(/href="privacy\.html"/g, 'href="/privacy"');

  const extracted: ExtractedPage = {
    styles,
    bodyHtml: body.trim(),
    inlineScripts,
    externalScripts,
  };
  pageCache.set(templateName, extracted);
  return extracted;
}
