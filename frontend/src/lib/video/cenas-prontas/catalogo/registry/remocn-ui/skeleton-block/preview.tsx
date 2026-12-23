// @ts-nocheck — Remocn (MIT), registry/remocn-ui/skeleton-block/preview.tsx @ f6aee74; imports reescritos para o motor do dn.estudio.
"use client";

import { useRemocnTheme } from "../core";
import { SkeletonBlock } from "./";

export interface SkeletonBlockPreviewProps {
  width?: number;
  height?: number;
  radius?: number;
  speed?: number;
}

export function SkeletonBlockPreview({
  width = 240,
  height = 20,
  radius = 6,
  speed,
}: SkeletonBlockPreviewProps) {
  const theme = useRemocnTheme();

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: theme.background,
      }}
    >
      <SkeletonBlock
        width={width}
        height={height}
        radius={radius}
        speed={speed}
      />
    </div>
  );
}
