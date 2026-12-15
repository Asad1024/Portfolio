"use client";

import { motion } from "framer-motion";

/** Rises into place as it scrolls into view. `eager` is for content already
 *  on screen when the page opens: it rises in CSS, from the server's HTML, so
 *  it never waits for (or depends on) JavaScript to become visible. */
export function Reveal({
  children,
  delay = 0,
  y = 32,
  className,
  eager = false,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  eager?: boolean;
}) {
  if (eager) {
    return (
      <div
        className={`rise-in ${className ?? ""}`}
        style={{ animationDelay: `${delay}s`, ["--rise" as string]: `${y}px` }}
      >
        {children}
      </div>
    );
  }
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.21, 0.6, 0.35, 1] }}
    >
      {children}
    </motion.div>
  );
}
