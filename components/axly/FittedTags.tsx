"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Tag } from "@/components/axly/ui";

const GAP = 4; // gap-1

/**
 * One line of tags that shows as many whole tags as the width allows,
 * followed by a "+N" chip for the hidden ones (listed in its tooltip).
 * Tags are measured in an invisible copy, then recalculated on every resize.
 */
export function FittedTags({ tags }: { tags: string[] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(tags.length);
  const tagsKey = tags.join("\u0001");

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;

    const compute = () => {
      const available = box.clientWidth;
      const chips = Array.from(measure.children) as HTMLElement[];
      const widths = chips.slice(0, tags.length).map((c) => c.offsetWidth);
      const moreWidth = chips[tags.length]?.offsetWidth ?? 32;
      const total = widths.reduce((s, w, i) => s + w + (i > 0 ? GAP : 0), 0);
      if (total <= available) {
        setVisible(tags.length);
        return;
      }
      // keep room for the "+N" chip
      let used = 0;
      let count = 0;
      for (let i = 0; i < widths.length; i++) {
        const next = used + (count > 0 ? GAP : 0) + widths[i];
        if (next + GAP + moreWidth > available) break;
        used = next;
        count++;
      }
      // a single very long tag: show it shortened rather than only "+N"
      setVisible(Math.max(count, 1));
    };

    compute();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(compute);
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagsKey]);

  const hidden = tags.slice(visible);

  return (
    <div ref={boxRef} className="relative h-[22px] min-w-0 overflow-hidden">
      {/* invisible copy used only to measure each tag at its natural width */}
      <div ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 flex gap-1 whitespace-nowrap">
        {tags.map((tg) => (
          <Tag key={tg} className="shrink-0">#{tg}</Tag>
        ))}
        <Tag className="shrink-0 tabular-nums">+{tags.length}</Tag>
      </div>

      <div className="flex flex-nowrap gap-1">
        {tags.slice(0, visible).map((tg) => (
          <Tag key={tg} className="min-w-0 max-w-full">
            <span className="truncate">#{tg}</span>
          </Tag>
        ))}
        {hidden.length > 0 && (
          <span title={hidden.map((h) => `#${h}`).join("  ")}>
            <Tag className="shrink-0 tabular-nums">+{hidden.length}</Tag>
          </span>
        )}
      </div>
    </div>
  );
}
