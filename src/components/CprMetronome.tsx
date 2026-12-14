"use client";

import { useEffect, useRef, useState } from "react";
import { HeartPulse, Volume2, VolumeX } from "lucide-react";

export function CprMetronome() {
  const [active, setActive] = useState(false);
  const [bpm, setBpm] = useState(110);
  const [beatCount, setBeatCount] = useState(0);
  const [pulseOn, setPulseOn] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!active) return;

    const intervalMs = Math.round(60000 / bpm);

    const playTick = () => {
      try {
        if (!audioCtxRef.current) {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.09);
      } catch {
        // Ignore browser audio block if muted
      }

      setBeatCount((c) => c + 1);
      setPulseOn(true);
      setTimeout(() => setPulseOn(false), 140);
    };

    playTick();
    const timer = setInterval(playTick, intervalMs);
    return () => clearInterval(timer);
  }, [active, bpm]);

  return (
    <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition-transform duration-100 ${
              pulseOn
                ? "scale-110 border-rose-300 bg-rose-500 text-white shadow-lg shadow-rose-500/50"
                : "scale-100 border-rose-500/50 bg-rose-950 text-rose-300"
            }`}
          >
            <HeartPulse className="h-6 w-6" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">
              CPR Compression Metronome ({bpm} BPM)
            </div>
            <div className="text-xs text-rose-200/80">
              Push hard &amp; fast center of chest (5–6 cm depth)
              {active ? ` • Compressions: ${beatCount}` : ""}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-xs">
            {[100, 110].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setBpm(val)}
                className={`rounded-md px-2 py-1 font-semibold transition ${
                  bpm === val
                    ? "bg-rose-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {val} BPM
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!active) {
                setBeatCount(0);
              } else {
                setPulseOn(false);
              }
              setActive((prev) => !prev);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-95 ${
              active
                ? "bg-white text-rose-900 hover:bg-rose-100"
                : "bg-rose-600 text-white hover:bg-rose-500"
            }`}
          >
            {active ? (
              <>
                <VolumeX className="h-4 w-4" />
                <span>Stop Pulse</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" />
                <span>Start {bpm} BPM</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
