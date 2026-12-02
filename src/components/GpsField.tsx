"use client";

import { useState } from "react";

interface Props {
  labels: { capture: string; captured: string; unavailable: string; denied: string; clear: string };
}

/** Captures the device location once (high accuracy). Registration still works without it (manual fallback = leave empty). */
export function GpsField({ labels }: Props) {
  const [pos, setPos] = useState<{ lat: number; lng: number; at: string; acc: number } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  function capture() {
    if (!("geolocation" in navigator)) {
      setMsg(labels.unavailable);
      return;
    }
    setBusy(true);
    setMsg("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({
          lat: Number(p.coords.latitude.toFixed(6)),
          lng: Number(p.coords.longitude.toFixed(6)),
          at: new Date(p.timestamp).toISOString(),
          acc: Math.round(p.coords.accuracy),
        });
        setBusy(false);
      },
      () => {
        setMsg(labels.denied);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  return (
    <div className="gps">
      <input type="hidden" name="latitude" value={pos ? String(pos.lat) : ""} />
      <input type="hidden" name="longitude" value={pos ? String(pos.lng) : ""} />
      <input type="hidden" name="gps_captured_at" value={pos ? pos.at : ""} />
      <button type="button" className="btn secondary" onClick={capture} disabled={busy}>
        {busy ? "…" : labels.capture}
      </button>
      {pos ? (
        <p className="muted">
          {labels.captured}: {pos.lat}, {pos.lng} (±{pos.acc} m){" "}
          <button type="button" className="link" onClick={() => setPos(null)}>
            {labels.clear}
          </button>
        </p>
      ) : null}
      {msg ? <p className="msg error">{msg}</p> : null}
    </div>
  );
}
