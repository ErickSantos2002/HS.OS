// @ts-nocheck — Remocn (MIT), registry/remocn-ui/slider/preview.tsx @ f6aee74; imports reescritos para o motor do dn.estudio.
"use client";

import { Slider, type SliderThumbState } from "./";

export interface SliderPreviewProps {
  value?: number;
  thumbState?: SliderThumbState;
  width?: number;
  showValue?: boolean;
}

export function SliderPreview({
  value = 40,
  thumbState = "idle",
  width = 320,
  showValue = true,
}: SliderPreviewProps) {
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
      <Slider
        value={value}
        thumbState={thumbState}
        width={width}
        showValue={showValue}
      />
    </div>
  );
}
