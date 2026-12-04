"use client";

// The header's home link. Its logo hides the yellow marks until hover, springs
// them up into place, and shakes them on click.
// Spec: docs/specs/components.md, "The shell".
import { useRef } from "react";
import logo from "../logo.svg";

// The marks exactly as logo.svg draws them; "#plain" hides them in the image.
const MARKS = ["M99 190 78 155", "M69 216 35 195", "M443 197 471 165"];
const DELAYS = ["delay-0", "delay-75", "delay-150"];

export function HomeLink() {
  const marks = useRef<(SVGPathElement | null)[]>([]);

  // Runs on press rather than release: the link leaves the page soon after.
  // Each mark rocks about its own center (transform-box: fill-box). All rock
  // the same way, so the two on the left keep a visible gap.
  function shake() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    marks.current.forEach((mark, index) => {
      // Two back-and-forth rocks. The keyframes' own easing smooths each swing;
      // easing the whole run would bunch the middle ones together.
      const rotate = [0, -20, 16, -11, 5, 0].map((turn) => `${turn}deg`);
      mark?.animate({ rotate, easing: "ease-in-out" }, { duration: 800, delay: index * 60 });
    });
  }

  return (
    <a
      href="/"
      className="group inline-flex min-h-11 items-center gap-2 font-heading text-lg font-semibold"
      onPointerDown={(event) => { if (event.button === 0) shake(); }}
      // Enter reports a click with no pointer press (detail 0).
      onClick={(event) => { if (event.detail === 0) shake(); }}
    >
      <span className="relative size-9">
        {/* Decorative: the name follows. An SVG gains nothing from next/image. */}
        <img src={`${logo.src}#plain`} alt="" width={36} height={36} draggable={false} />
        <svg viewBox="0 0 512 512" aria-hidden="true" className="absolute inset-0 size-9 fill-none stroke-person-4">
          <g strokeWidth="20" strokeLinecap="round">
            {MARKS.map((d, index) => (
              <path
                key={d}
                ref={(mark) => { marks.current[index] = mark; }}
                d={d}
                className={`origin-center [transform-box:fill-box] translate-y-[110px] opacity-0 transition-[translate,opacity] duration-400 ease-[cubic-bezier(0.34,1.9,0.64,1)] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 group-active:translate-y-0 group-active:opacity-100 motion-reduce:transition-none ${DELAYS[index]}`}
              />
            ))}
          </g>
        </svg>
      </span>
      <span>Split <span className="text-brand">Bill</span></span>
    </a>
  );
}
