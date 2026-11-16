"use client";
import { useState, useEffect } from "react";

export function DigiCraftBanner() {
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    setHidden(false);
  }, []);

  if (hidden) return null;

  return (
    <>
      <div style={{ height: 32 }} />
      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          height: 32,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(17,24,39,0.92)",
          backdropFilter: "blur(8px)",
          color: "#d1d5db",
          fontSize: 12,
          fontFamily: "-apple-system,BlinkMacSystemFont,sans-serif",
          zIndex: 2147483647,
          borderTop: "1px solid rgba(75,85,99,0.4)",
        }}
      >
        <span>
          Built with{" "}
          <span style={{ color: "#d7ff3f" }}>YouCraft</span>
        </span>
      </div>
    </>
  );
}
