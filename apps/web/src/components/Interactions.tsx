"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";

export function triggerHaptic(pattern: "light" | "success" | "error" = "light") {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (pattern === "success") navigator.vibrate([12, 24, 18]);
  else if (pattern === "error") navigator.vibrate([25, 30, 25]);
  else navigator.vibrate(10);
}

/**
 * 8.5 Bouncing Apple-style spring switch
 */
export function BouncingSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => {
        triggerHaptic("light");
        onChange(!checked);
      }}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ${
        checked ? "bg-[#34C759]" : "bg-black/15"
      }`}
    >
      <span
        className={`hig-switch-thumb inline-block h-6 w-6 rounded-full bg-white shadow-md ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

/**
 * 8.5 Rolling animated counter for metrics & cold-storage temperatures
 */
export function RollingNumber({
  value,
  prefix = "",
  suffix = "",
}: {
  value: number;
  prefix?: string;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const start = prevRef.current;
    const diff = value - start;
    if (diff === 0) return;
    const duration = 420;
    const startTime = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + diff * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = value;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

/**
 * 8.2 Slide to send a request / confirm slot hold
 */
export function SlideToSend({
  label,
  disabled,
  onComplete,
}: {
  label: string;
  disabled?: boolean;
  onComplete: () => void;
}) {
  const [pct, setPct] = useState(0);

  function handleRelease(nextPct: number) {
    if (disabled) {
      triggerHaptic("error");
      setPct(0);
      return;
    }
    if (nextPct >= 82) {
      triggerHaptic("success");
      setPct(100);
      onComplete();
      setTimeout(() => setPct(0), 450);
    } else {
      setPct(0);
    }
  }

  return (
    <div className="relative h-11 w-full rounded-full bg-[#F2F2F7] border border-black/10 overflow-hidden select-none flex items-center px-1.5">
      <div
        className="absolute inset-y-0 left-0 bg-[#007AFF]/15 transition-all duration-75"
        style={{ width: `${pct}%` }}
      />
      <span className="w-full text-center text-xs font-semibold text-[#1C1C1E] pointer-events-none z-10">
        {pct >= 82 ? "Confirmed!" : label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        aria-label={label}
        onChange={(e) => setPct(Number(e.target.value))}
        onMouseUp={(e) => handleRelease(Number((e.target as HTMLInputElement).value))}
        onTouchEnd={(e) => handleRelease(Number((e.target as HTMLInputElement).value))}
        className="absolute inset-0 w-full h-full opacity-0 cursor-grab z-20"
      />
      <div
        className="pointer-events-none absolute left-1.5 h-8 w-8 rounded-full bg-[#007AFF] text-white flex items-center justify-center shadow-sm transition-transform duration-75"
        style={{ transform: `translateX(${pct * 1.9}px)` }}
      >
        <ChevronRight className="w-4 h-4" />
      </div>
    </div>
  );
}

/**
 * 8.4 Hold to delete data / withdraw consent (1.4s hold with live progress bar)
 */
export function HoldToDeleteButton({
  label,
  onConfirm,
}: {
  label: string;
  onConfirm: () => void;
}) {
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<number | null>(null);

  function startHold() {
    triggerHaptic("light");
    const start = performance.now();
    const duration = 1400;
    const step = () => {
      const elapsed = performance.now() - start;
      const next = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgress(next);
      if (next >= 100) {
        triggerHaptic("error");
        onConfirm();
        setProgress(0);
      } else {
        timerRef.current = requestAnimationFrame(step);
      }
    };
    timerRef.current = requestAnimationFrame(step);
  }

  function cancelHold() {
    if (timerRef.current) cancelAnimationFrame(timerRef.current);
    setProgress(0);
  }

  return (
    <button
      type="button"
      onMouseDown={startHold}
      onMouseUp={cancelHold}
      onMouseLeave={cancelHold}
      onTouchStart={startHold}
      onTouchEnd={cancelHold}
      className="relative overflow-hidden flex items-center gap-1.5 px-3.5 py-2 text-[11px] font-semibold text-[#FF3B30] bg-[#FF3B30]/5 rounded-xl border border-[#FF3B30]/20 select-none"
    >
      <span
        className="absolute inset-y-0 left-0 bg-[#FF3B30]/20 transition-none"
        style={{ width: `${progress}%` }}
      />
      <Trash2 className="w-3.5 h-3.5 relative z-10" />
      <span className="relative z-10">{progress > 0 ? `Holding ${progress}%...` : label}</span>
    </button>
  );
}
