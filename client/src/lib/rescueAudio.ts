let whistleTimer: number | null = null;
let whistleCtx: AudioContext | null = null;
let whistleOscA: OscillatorNode | null = null;
let whistleOscB: OscillatorNode | null = null;
let whistleGain: GainNode | null = null;
let wakeLockSentinel: { release: () => Promise<void> } | null = null;

function createAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export function playCheckInChirp(): void {
  const ctx = createAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 300);
  } catch {
    void ctx.close().catch(() => undefined);
  }
}

export function stopRescueWhistle(): void {
  if (whistleTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(whistleTimer);
    whistleTimer = null;
  }
  try {
    whistleOscA?.stop();
    whistleOscB?.stop();
  } catch {
    // Ignore stop errors
  }
  whistleOscA = null;
  whistleOscB = null;
  whistleGain = null;
  if (whistleCtx) {
    void whistleCtx.close().catch(() => undefined);
    whistleCtx = null;
  }
}

/**
 * International Alpine Distress Signal:
 * 6 piercing 3.15 kHz blasts per minute (1.1s ON / 1.4s OFF x6, then listen pause).
 */
export function startRescueWhistle(onPulse?: (sounding: boolean, blastNum: number) => void): boolean {
  stopRescueWhistle();
  const ctx = createAudioCtx();
  if (!ctx) {
    return false;
  }
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();

    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(3150, ctx.currentTime);
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(3280, ctx.currentTime);

    gain.gain.setValueAtTime(0.0, ctx.currentTime);
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(ctx.destination);

    oscA.start();
    oscB.start();

    whistleCtx = ctx;
    whistleOscA = oscA;
    whistleOscB = oscB;
    whistleGain = gain;

    const cycleMs = 60_000;
    const startedAt = Date.now();

    const updateEnvelope = () => {
      if (!whistleCtx || !whistleGain) return;
      const elapsed = (Date.now() - startedAt) % cycleMs;
      // 6 blasts inside first 15 seconds (2.5s cadence: 1.1s ON, 1.4s OFF), 45s listen window
      const inBlastWindow = elapsed < 15_000;
      const slotMs = elapsed % 2_500;
      const sounding = inBlastWindow && slotMs < 1_100;
      const blastNum = inBlastWindow ? Math.min(6, Math.floor(elapsed / 2_500) + 1) : 0;
      whistleGain.gain.setTargetAtTime(sounding ? 0.36 : 0.0001, whistleCtx.currentTime, 0.02);
      onPulse?.(sounding, blastNum);
    };

    updateEnvelope();
    whistleTimer = window.setInterval(updateEnvelope, 180);
    return true;
  } catch {
    stopRescueWhistle();
    return false;
  }
}

export async function acquireScreenWakeLock(): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const wl = (navigator as unknown as {
    wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
  }).wakeLock;
  if (!wl) return;
  try {
    if (!wakeLockSentinel) {
      wakeLockSentinel = await wl.request('screen');
    }
  } catch {
    // Wake lock optional when unsupported or denied
  }
}

export function releaseScreenWakeLock(): void {
  if (!wakeLockSentinel) return;
  const current = wakeLockSentinel;
  wakeLockSentinel = null;
  void current.release().catch(() => undefined);
}
