// Pure aiming and hit detection (no DOM).
export const wrap = d => ((d + 540) % 360) - 180;

// Where the top of the phone points. yaw: + is right of centre. pitch: + is up.
export function aim(alpha, beta, alpha0) {
  const r = Math.PI / 180;
  return { yaw: -wrap(alpha - alpha0), pitch: Math.asin(Math.sin(beta * r)) / r };
}

export function nearest(kit, a) {
  let best = null, bd = Infinity;
  for (const d of kit) {
    const dist = Math.hypot(wrap(d.yaw - a.yaw) * Math.cos(a.pitch * Math.PI / 180), d.pitch - a.pitch);
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

// A hit = a fast downward swing that suddenly slows down.
export function hitDetector(threshold = () => 180) {
  let prev = null, peak = 0, last = -1e9;
  return (pitch, t) => {
    if (!prev || t - prev.t > 200) { prev = { pitch, t }; peak = 0; return 0; }
    if (t - prev.t < 4) return 0;
    const speed = (prev.pitch - pitch) / ((t - prev.t) / 1000); // + is downward
    prev = { pitch, t };
    if (speed > peak) peak = speed;
    if (peak > threshold() && speed < peak * 0.35) {
      const v = Math.min(1, 0.3 + (peak - threshold()) / 600);
      peak = 0;
      if (t - last < 90) return 0;
      last = t;
      return v;
    }
    if (speed < 0) peak = 0;
    return 0;
  };
}
