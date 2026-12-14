"use client";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function SplashScreen() {
  return (
    <div
      className="splash-stage"
      role="status"
      aria-live="polite"
      aria-label="Menyiapkan YONK JAYA"
    >
      <div className="splash-art" aria-hidden="true">
        <Image
          src="/hero-dashboard.png"
          alt=""
          width={500}
          height={500}
          sizes="(max-width: 640px) 64vw, 450px"
          preload
        />
        <span className="splash-lens" />
        <span className="splash-droplet" />
      </div>
      <div className="splash-wordmark">
        <span className="splash-brand">Terus Jaya Motor</span>
        <strong className="splash-title">Yonk <em>Jaya</em></strong>
        <span className="splash-caption">Membuka ruang kerja bengkel…</span>
        <div className="splash-progress" aria-hidden="true"><span /></div>
      </div>
    </div>
  );
}

/** The server and hydration snapshot agree; no artificial loading timeout. */
export function StartupSplash() {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const overlay = useRef<HTMLDivElement>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!ready || !overlay.current) return;
    let active = true;
    // Wait only for the overlay fade. Its decorative children animate indefinitely.
    const fade = overlay.current.getAnimations().map((animation) => animation.finished);
    void Promise.allSettled(fade).then(() => {
      if (active) setDismissed(true);
    });
    return () => { active = false; };
  }, [ready]);

  return (
    <>
      <div
        ref={overlay}
        className={`startup-splash${ready ? " is-ready" : ""}`}
        aria-hidden="true"
        hidden={dismissed}
      >
        {!dismissed && <SplashScreen />}
      </div>
      <noscript>
        <style>{".startup-splash { display: none; }"}</style>
      </noscript>
    </>
  );
}
