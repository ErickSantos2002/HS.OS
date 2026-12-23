// @ts-nocheck — Remocn (MIT), registry/remocn/drift/index.tsx @ f6aee74; imports reescritos para o motor do dn.estudio.
"use client";

import type React from "react";
import { AbsoluteFill, interpolate } from "../../../../remotion";
import { useSceneConfig, useSceneFrame } from "../frame-rate";
import { useGlide } from "../glide";

export interface DriftProps {
  children: React.ReactNode;
  grow?: number;
}

export function Drift({ children, grow = 0.035 }: DriftProps) {
  const glide = useGlide();
  const frame = useSceneFrame();
  const { durationInFrames } = useSceneConfig();
  const scale = interpolate(frame, [0, durationInFrames], [1, 1 + grow]);
  // The drift never rests, so the text under it is always marked as moving.
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})${glide(true)}` }}>
      {children}
    </AbsoluteFill>
  );
}
