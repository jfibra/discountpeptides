"use client";

import { useEffect, useRef } from "react";

interface LegacyPageShellProps {
  pageKey: string;
  styles: string;
  bodyHtml: string;
  inlineScripts: string[];
  externalScripts: string[];
}

export default function LegacyPageShell({
  pageKey,
  styles,
  bodyHtml,
  inlineScripts,
  externalScripts,
}: LegacyPageShellProps) {
  const ranRef = useRef<string | null>(null);

  useEffect(() => {
    // Prevent double-execution in React StrictMode for the same pageKey
    if (ranRef.current === pageKey) return;
    ranRef.current = pageKey;

    const injected: HTMLScriptElement[] = [];

    // Execute inline scripts sequentially in global scope so inline onclick handlers work identically
    for (const code of inlineScripts) {
      const script = document.createElement("script");
      script.dataset.dpRuntime = pageKey;
      script.textContent = code;
      document.body.appendChild(script);
      injected.push(script);
    }

    // Load external page scripts (member-sales.js, site-guide-widget.js, site-motion.js)
    for (const src of externalScripts) {
      const script = document.createElement("script");
      script.dataset.dpRuntime = pageKey;
      script.src = src;
      script.async = false;
      document.body.appendChild(script);
      injected.push(script);
    }

    // Re-trigger scroll-reveal observer if site-motion.js is already loaded
    const w = window as unknown as { dpObserveReveals?: (root?: Document | Element) => void };
    if (typeof w.dpObserveReveals === "function") {
      w.dpObserveReveals(document);
    }

    return () => {
      document.body.classList.remove("compound-mode");
      for (const el of injected) {
        if (el.parentNode) el.parentNode.removeChild(el);
      }
      ranRef.current = null;
    };
  }, [pageKey, inlineScripts, externalScripts]);

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: styles }} />
      <div
        id="dp-page-root"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: bodyHtml }}
      />
    </>
  );
}
