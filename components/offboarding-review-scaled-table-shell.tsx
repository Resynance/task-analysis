"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const DEFAULT_DESIGN_WIDTH_PX = 1320;

function detectZoomSupport(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("zoom", "1")
  );
}

type Props = {
  children: ReactNode;
  className?: string;
  designWidth?: number;
};

export function OffboardingReviewScaledTableShell({
  children,
  className,
  designWidth = DEFAULT_DESIGN_WIDTH_PX,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [contentHeight, setContentHeight] = useState<number | null>(null);
  // Defer zoom detection until after mount so SSR HTML matches the first client render.
  const [supportsZoom, setSupportsZoom] = useState(false);

  useLayoutEffect(() => {
    setSupportsZoom(detectZoomSupport());
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const update = () => {
      const available = viewport.clientWidth;
      if (available <= 0) return;
      const nextScale = Math.min(1, available / designWidth);
      setScale(nextScale);
      setContentHeight(content.scrollHeight);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [designWidth]);

  const scaled = scale < 0.999;
  const innerWidth = scaled ? designWidth : "100%";

  const innerStyle: CSSProperties = supportsZoom
    ? {
        zoom: scale,
        width: innerWidth,
      }
    : scaled
      ? {
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          width: designWidth,
          height: contentHeight ?? undefined,
        }
      : {
          width: "100%",
        };

  const wrapperStyle: CSSProperties | undefined =
    !supportsZoom && scaled && contentHeight
      ? { height: contentHeight * scale }
      : undefined;

  return (
    <div
      ref={viewportRef}
      className={className ?? ""}
      style={{ overflowX: "hidden", overflowY: "auto" }}
    >
      <div style={wrapperStyle}>
        <div ref={contentRef} style={innerStyle}>
          {children}
        </div>
      </div>
    </div>
  );
}
