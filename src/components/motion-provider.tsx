"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

/* framer-motion's own switch for reduced motion: with "user", every motion
   component on the site drops its transforms and keeps only opacity for a
   visitor who has asked the system for less movement. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
