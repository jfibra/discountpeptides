import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Page not found — Discount Peptides",
  description: "This page does not exist.",
  robots: { index: false, follow: true },
};

/** 404 for addresses with no page (the site and the admin have separate root layouts). */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "linear-gradient(180deg, #07140F 0%, #05100B 55%, #07140F 100%)",
          color: "#E7F5EE",
          fontFamily: "Inter, system-ui, -apple-system, Segoe UI, sans-serif",
        }}
      >
        <main style={{ textAlign: "center", padding: 24 }}>
          <p style={{ fontSize: 13, letterSpacing: "0.12em", textTransform: "uppercase", color: "#6EE7B7", margin: 0 }}>404</p>
          <h1 style={{ fontSize: 28, margin: "10px 0 8px" }}>Page not found</h1>
          <p style={{ color: "#A7C4B5", margin: "0 0 22px" }}>The page you asked for doesn&apos;t exist or has moved.</p>
          <Link href="/" style={{ color: "#07140F", background: "#6EE7B7", padding: "10px 18px", borderRadius: 999, fontWeight: 600, textDecoration: "none" }}>
            Compare peptide prices
          </Link>
        </main>
      </body>
    </html>
  );
}
