// @ts-nocheck — Remocn (MIT), registry/remocn-ui/progress/preview.tsx @ f6aee74; imports reescritos para o motor do dn.estudio.
"use client";

import { Progress } from "./";

export interface ProgressPreviewProps {
  value?: number;
  width?: number;
  showLabel?: boolean;
}

export function ProgressPreview({
  value = 62,
  width = 320,
  showLabel = true,
}: ProgressPreviewProps) {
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
      <Progress value={value} width={width} showLabel={showLabel} />
    </div>
  );
}
