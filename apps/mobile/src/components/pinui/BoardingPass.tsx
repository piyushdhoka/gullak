"use client";
"use no memo"; // vendored pinui code reads refs during render: keep the React Compiler off it

// From pinui (https://www.pinui.xyz/components/boarding-pass), drawn as a restaurant bill: items, total,
// how it was paid and Gullak's "Filed" stamp. Tear the stub and the bill flies off, filed. Website only (DOM + three.js).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import TearTicket from "./boarding-pass-tear";
import {
  BARCODE,
  BODY,
  DEFAULT_FLIGHT,
  INK,
  PASS,
  barcodeBars,
  buildLayout,
  rasterizeTicket,
  type Flight,
  type Item,
} from "./boarding-pass-layout";
import { SoundDesigner } from "./boarding-pass-sound";
import type { FlightScene, StubPose } from "./boarding-pass-flight";
import "./boarding-pass.css";

/* ══ Boarding Pass ════════════════════════════════════════
   A boarding pass you tear to board. Grab the stub and pull:
   the paper bridges along the perforation stretch into fibres
   and snap one by one, and the tear runs along the line as you
   pull. Let go of the free stub and the whole pass dissolves
   into particles, pixel for pixel where the ink was, which arc
   onto the hull of a little airliner; the plane solidifies,
   winds up and takes off on a climbing turn toward you,
   trailing contrails. Then it prints you a new pass.

   ── NO HITCH ON THE TEAR ────────────────────────────────
   Everything the flight needs is prepared when the pass
   mounts: the font is loaded, the pass is rasterised from the
   same draw list the DOM prints, the hull is sampled and the
   shaders compiled. three.js arrives in its own chunk, after
   the pass is already on screen.

   ── SOUND ───────────────────────────────────────────────
   Synthesised with Web Audio, scheduled on the same clock as
   the flight: fibre ticks, the rip, a glitter of grains, a
   lock-in chord, the engines spooling and a Doppler flyby. It
   only answers your own gestures; pass sound={false} to
   silence it.

   Without WebGL, or with reduced motion, the stub still tears
   and the pass is simply reprinted. Enter or Space on the stub
   tears it from the keyboard. */

export type BoardingPassProps = {
  /** What is printed on the pass. */
  flight?: Flight;
  theme?: "light" | "dark";
  /** The synthesised sound design. */
  sound?: boolean;
};

/** DOM renderer for the shared draw list. */
function PassBody({ items }: { items: Item[] }) {
  const shapes = items.filter((i) => i.kind !== "text");
  const texts = items.filter((i) => i.kind === "text");
  return (
    <>
      <svg className="pbp-shapes" viewBox={`0 0 ${BODY.w} ${BODY.h}`} aria-hidden="true">
        {shapes.map((s, i) => {
          switch (s.kind) {
            case "rect":
              return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill} />;
            case "disc":
              return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} />;
            case "ring":
              return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill="none" stroke={s.stroke} strokeWidth={s.width} />;
            case "dots":
              return (
                <line
                  key={i}
                  x1={s.x1}
                  x2={s.x2}
                  y1={s.y}
                  y2={s.y}
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeLinecap="round"
                  strokeDasharray={`0 ${s.gap}`}
                />
              );
            case "glyph":
              return <path key={i} d={s.path} fill={s.color} transform={`translate(${s.x} ${s.y}) scale(${s.size / 24})`} />;
            default:
              return null;
          }
        })}
      </svg>
      {texts.map((s, i) =>
        s.kind === "text" ? (
          <span
            key={i}
            className="pbp-text"
            style={{
              top: s.y,
              fontSize: s.size,
              fontWeight: s.weight,
              color: s.color,
              ...(s.align === "right"
                ? { right: BODY.w - s.x }
                : s.align === "center"
                  ? { left: s.x, transform: "translateX(-50%)" }
                  : { left: s.x }),
            }}
          >
            {s.text}
          </span>
        ) : null,
      )}
    </>
  );
}

function Barcode({ value }: { value: string }) {
  const bars = useMemo(() => barcodeBars(value, BARCODE.w), [value]);
  return (
    <svg className="pbp-barcode" viewBox={`0 0 ${BARCODE.w} ${BARCODE.h}`} role="img" aria-label={`Barcode ${value}`}>
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={BARCODE.h} fill={INK.ink} />
      ))}
    </svg>
  );
}

type Phase = "idle" | "flying" | "done";

export default function BoardingPass({ flight = DEFAULT_FLIGHT, theme = "dark", sound = true }: BoardingPassProps) {
  const items = useMemo(() => buildLayout(flight), [flight]);
  const barcodeValue = flight.ref;
  const reduce = useReducedMotion();
  const [torn, setTorn] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [holding, setHolding] = useState(false);
  const [sfx, setSfx] = useState<SoundDesigner | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<FlightScene | null>(null);
  const stubPoseRef = useRef<StubPose | null>(null);
  const releaseTimer = useRef(0);
  const soundOn = useRef(sound);
  soundOn.current = sound;

  // one audio engine for the component's lifetime
  useEffect(() => {
    const engine = new SoundDesigner(soundOn.current);
    setSfx(engine);
    return () => engine.dispose();
  }, []);

  useEffect(() => sfx?.setEnabled(sound), [sfx, sound]);

  // Prepare the flight ahead of time so the tear itself never hitches:
  // font → rasterise body + stub → sample the plane → compile shaders.
  useEffect(() => {
    let cancelled = false;
    let scene: FlightScene | null = null;
    const body = bodyRef.current;
    // the family the page actually resolved (next/font renames it), so the canvas prints in the same face
    const family = body ? getComputedStyle(body).fontFamily : '"Roboto Condensed", sans-serif';
    Promise.all(["400", "500", "700"].map((w) => document.fonts.load(`${w} 16px ${family}`)))
      .catch(() => [])
      .then(() => import("./boarding-pass-flight"))
      .then(({ FlightScene, pickQuality }) => {
        if (cancelled) return;
        const quality = pickQuality();
        try {
          scene = new FlightScene(rasterizeTicket(items, barcodeBars(barcodeValue, BARCODE.w), family, quality.particles), quality);
          sceneRef.current = scene;
        } catch {
          // no WebGL: the tear still works; it just skips the flight
          sceneRef.current = null;
        }
      })
      .catch(() => {
        sceneRef.current = null;
      });
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [items, barcodeValue]);

  useEffect(() => () => window.clearTimeout(releaseTimer.current), []);

  const onTear = useCallback(() => {
    setTorn(true);
    setHolding(false);
    const scene = sceneRef.current;
    const body = bodyRef.current;
    const pose = stubPoseRef.current;
    stubPoseRef.current = null;
    if (reduce || !scene || !body) {
      setPhase("done");
      return;
    }
    sfx?.flight();
    scene.play(
      () => body.getBoundingClientRect(),
      pose,
      () => setPhase("done"),
      (frame) => sfx?.frame(frame),
    );
    setPhase("flying");
  }, [reduce, sfx]);

  const reprint = () => {
    if (soundOn.current) sfx?.unlock();
    sfx?.print();
    setPhase("idle");
    setTorn(false);
  };

  // Audio needs a gesture to start; the first touch on the ticket is it.
  // The cursor tilt also freezes while the stub is in hand, so the geometry
  // the particles inherit is flat and exact.
  const onPointerDownCapture = () => {
    if (soundOn.current) sfx?.unlock();
    window.clearTimeout(releaseTimer.current);
    setHolding(true);
  };
  const onPointerUp = () => {
    if (soundOn.current) sfx?.unlock(); // iOS only accepts some gestures for audio; release is one
    window.clearTimeout(releaseTimer.current);
    releaseTimer.current = window.setTimeout(() => setHolding(false), 1400);
  };

  return (
    <section className="pbp" data-theme={theme} data-phase={phase} aria-label="A bill Gullak sorted">
      <div
        className="pbp-ticket"
        onPointerDownCapture={onPointerDownCapture}
        onPointerUp={onPointerUp}
        onKeyDownCapture={() => soundOn.current && sfx?.unlock()}
      >
        <TearTicket
          orientation="vertical"
          torn={torn}
          onTear={onTear}
          onSnap={(i, n) => sfx?.snap(i, n)}
          onFree={() => {
            sfx?.rip();
            navigator.vibrate?.(12); // Android: a tick in the hand as the stub comes free
          }}
          onRelease={(pose) => {
            stubPoseRef.current = pose;
          }}
          width={PASS.width}
          height={PASS.height}
          stubSize={PASS.stub}
          radius={PASS.radius}
          notch={PASS.notch}
          holes={34}
          holeSize={2.4}
          tearAngle={28}
          stretch={26}
          resistance={0.5}
          rotate={0}
          tilt={phase === "idle" && !holding}
          tiltMax={7}
          parallax={4}
          background={INK.paper}
          color={INK.ink}
          border
          borderColor={INK.ink}
          recenter={false}
          disabled={phase !== "idle"}
          ariaLabel="Tear off the stub to file the bill"
          stub={
            <div className="pbp-stub">
              <Barcode value={barcodeValue} />
            </div>
          }
        >
          <div ref={bodyRef} className="pbp-body">
            <PassBody items={items} />
          </div>
        </TearTicket>
      </div>

      <div className="pbp-caption" aria-live="polite">
        <p className="pbp-hint" data-active={phase === "idle" ? "" : undefined}>
          Pull the stub to file it in Gullak
        </p>
        <div className="pbp-done" data-active={phase === "done" ? "" : undefined}>
          <p>
            {flight.total} at {flight.shop}, filed under {flight.category}. Nothing typed.
          </p>
          <button type="button" className="pbp-button" onClick={reprint} tabIndex={phase === "done" ? 0 : -1}>
            Print another bill
          </button>
        </div>
      </div>
    </section>
  );
}
