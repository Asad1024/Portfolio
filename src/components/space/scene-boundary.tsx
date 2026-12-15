"use client";

import { Component, type ReactNode } from "react";
import { groundFlight } from "./use-flight-mode";

/* The 3D scene's own safety net. Anything thrown inside the canvas (a shader
   that won't compile on some GPU, a texture that fails) would otherwise
   reach the page's error screen; here it takes only the scene down, and the
   page lays itself flat, the same as for a browser without WebGL. A lost
   GPU context (the "scene-lost" event, from the canvas) is treated the same. */
export class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private onLost = () => {
    this.setState({ failed: true });
    groundFlight();
  };

  componentDidMount() {
    window.addEventListener("scene-lost", this.onLost);
  }

  componentWillUnmount() {
    window.removeEventListener("scene-lost", this.onLost);
  }

  componentDidCatch(error: unknown) {
    console.error("3D scene failed; continuing without it.", error);
    groundFlight();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
