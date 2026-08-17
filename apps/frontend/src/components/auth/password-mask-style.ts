import type { CSSProperties } from "react";

// The browser's native masked-bullet glyph renders noticeably smaller than
// this font's regular characters at the same font-size, making a filled
// password field look tiny/thin next to every other input — bump size and
// spacing only while masked so the dots read at a comparable visual weight.
// Inline styles (not a Tailwind class) so this reliably overrides each
// panel's own text-[16px] input class regardless of Tailwind's utility
// order — two same-specificity font-size classes don't guarantee the later
// one in the className string actually wins the cascade.
export function passwordMaskStyle(masked: boolean): CSSProperties {
  return masked ? { fontSize: "22px", letterSpacing: "0.12em" } : {};
}
