"use client";

import { motion } from "framer-motion";

/* Headline words rising into place one after another, each from behind its
   own mask, when the line scrolls into view. Words rather than letters: it
   keeps the line readable while it moves and the accessible name intact. */
export function SplitReveal({
  text,
  className,
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  /* The same markup either way, so the server's HTML (which can't know the
     visitor's motion setting) always hydrates: with less motion asked for,
     MotionConfig (motion-provider) makes the rise instant. The line is read once, from a hidden
     copy; the moving words are hidden from assistive tech (a label on a bare
     span isn't announced reliably). */
  const words = text.split(" ");

  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className="inline-block"
            initial={{ y: "105%" }}
            whileInView={{ y: "0%" }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.8, delay: delay + i * 0.07, ease: [0.2, 0.7, 0.2, 1] }}
          >
            {w}
          </motion.span>
          {i < words.length - 1 && " "}
        </span>
      ))}
    </span>
  );
}
