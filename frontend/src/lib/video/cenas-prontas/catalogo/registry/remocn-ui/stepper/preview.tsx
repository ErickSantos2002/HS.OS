// @ts-nocheck — Remocn (MIT), registry/remocn-ui/stepper/preview.tsx @ f6aee74; imports reescritos para o motor do dn.estudio.
"use client";

import { Stepper } from "./";

export interface StepperPreviewProps {
  activeIndex?: number;
}

const DEMO_STEPS = ["Account", "Plan", "Done"];

export function StepperPreview({ activeIndex = 1 }: StepperPreviewProps) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "transparent",
      }}
    >
      <Stepper steps={DEMO_STEPS} activeIndex={activeIndex} />
    </div>
  );
}
