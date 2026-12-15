"use client";

/* The last resort: the root layout itself failed, so nothing of the site's
   styling can be assumed. Plain, dark and self-contained. */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#04050a",
          color: "#e8ecf5",
          fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
          textAlign: "center",
          padding: "2rem",
        }}
      >
        <main>
          <h1 style={{ fontSize: "2.5rem", fontWeight: 600, letterSpacing: "-0.04em", margin: 0 }}>
            Signal <span style={{ color: "#22d3ee" }}>lost.</span>
          </h1>
          <p style={{ color: "#8b93a7", marginTop: "1rem" }}>The site hit an error it couldn&apos;t recover from.</p>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", marginTop: "2rem" }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{ borderRadius: 999, border: 0, background: "#e8ecf5", color: "#04050a", padding: "0.85rem 1.5rem", fontSize: 14, fontWeight: 500, cursor: "pointer" }}
            >
              Try again
            </button>
            {/* a full reload, not the router: the router is what failed */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ borderRadius: 999, border: "1px solid rgba(232,236,245,.15)", color: "#e8ecf5", padding: "0.85rem 1.5rem", fontSize: 14, textDecoration: "none" }}>
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
