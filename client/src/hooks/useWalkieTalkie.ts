import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { AuthSession } from '../lib/authService';
import { getSupabase } from '../lib/supabase';

export interface IncomingSpeaker {
  senderId: string;
  senderName: string;
}

export interface UseWalkieTalkieOptions {
  groupId: string | null;
  session: AuthSession | null;
  onPersistVoice: (params: {
    audioBase64: string;
    mimeType: string;
    durationSec: number;
  }) => Promise<unknown>;
}

interface PttBroadcastPayload {
  senderId: string;
  senderName: string;
  audioBase64: string;
  mimeType: string;
  durationSec: number;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
    return 'audio/webm;codecs=opus';
  }
  if (MediaRecorder.isTypeSupported('audio/mp4')) {
    return 'audio/mp4';
  }
  if (MediaRecorder.isTypeSupported('audio/webm')) {
    return 'audio/webm';
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Unable to encode audio clip.'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Audio encoding failed.'));
    reader.readAsDataURL(blob);
  });
}

function playSquelchChirp(kind: 'start' | 'end', sharedCtx: AudioContext | null): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = sharedCtx && sharedCtx.state !== 'closed' ? sharedCtx : new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const freqs = kind === 'start' ? [680, 920] : [920, 620];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.055 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.052);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.056);
    });

    if (!sharedCtx) {
      window.setTimeout(() => {
        if (ctx.state !== 'closed') {
          void ctx.close().catch(() => undefined);
        }
      }, 220);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useWalkieTalkie({
  groupId,
  session,
  onPersistVoice,
}: UseWalkieTalkieOptions) {
  const [radioEnabled, setRadioEnabled] = useState(true);
  const [isTalking, setIsTalking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [incomingSpeaker, setIncomingSpeaker] = useState<IncomingSpeaker | null>(null);
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const isTalkingRef = useRef(false);
  const radioEnabledRef = useRef(radioEnabled);
  const currentUserIdRef = useRef<string | null>(session?.profile.id ?? null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const onPersistVoiceRef = useRef(onPersistVoice);

  radioEnabledRef.current = radioEnabled;
  currentUserIdRef.current = session?.profile.id ?? null;
  onPersistVoiceRef.current = onPersistVoice;

  const supported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cleanupCapture = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  }, []);

  useEffect(() => {
    if (!groupId || !session) {
      channelRef.current = null;
      return;
    }

    let cancelled = false;
    let activeChannel: RealtimeChannel | null = null;
    let clientRef: Awaited<ReturnType<typeof getSupabase>> | null = null;

    void getSupabase()
      .then((sb) => {
        if (cancelled) return;
        clientRef = sb;
        const channel = sb.channel(`alpinesync:ptt:${groupId}`, {
          config: { broadcast: { self: false } },
        });

        channel
          .on('broadcast', { event: 'ptt_audio' }, ({ payload }) => {
            const msg = payload as PttBroadcastPayload | undefined;
            if (!msg || !radioEnabledRef.current) return;
            if (msg.senderId && msg.senderId === currentUserIdRef.current) return;
            if (!msg.audioBase64) return;

            try {
              if (activeAudioRef.current) {
                activeAudioRef.current.pause();
                activeAudioRef.current = null;
              }
              const mime = msg.mimeType || 'audio/webm';
              const audio = new Audio(`data:${mime};base64,${msg.audioBase64}`);
              activeAudioRef.current = audio;
              setIncomingSpeaker({
                senderId: msg.senderId,
                senderName: msg.senderName || 'Squadmate',
              });

              const clearSpeaker = () => {
                setIncomingSpeaker((prev) =>
                  prev?.senderId === msg.senderId ? null : prev,
                );
                if (activeAudioRef.current === audio) {
                  activeAudioRef.current = null;
                }
              };

              audio.onended = clearSpeaker;
              audio.onerror = clearSpeaker;
              void audio.play().catch(clearSpeaker);
            } catch {
              setIncomingSpeaker(null);
            }
          })
          .subscribe();

        activeChannel = channel;
        channelRef.current = channel;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      setIncomingSpeaker(null);
      if (activeChannel && clientRef) {
        void clientRef.removeChannel(activeChannel);
        if (channelRef.current === activeChannel) {
          channelRef.current = null;
        }
      }
    };
  }, [groupId, session]);

  const startTalking = useCallback(async () => {
    if (isTalkingRef.current) return;
    if (!groupId || !session) {
      setError('Join a squad to use Walkie-Talkie radio.');
      return;
    }
    if (!radioEnabledRef.current) {
      setRadioEnabled(true);
    }
    if (!supported) {
      setError('Microphone recording is not supported in this browser.');
      return;
    }

    setError(null);
    isTalkingRef.current = true;
    setIsTalking(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
        },
      });

      if (!isTalkingRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        const tickMeter = () => {
          if (!isTalkingRef.current) return;
          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          setMicLevel(Math.min(1, rms * 3.4));
          rafRef.current = window.requestAnimationFrame(tickMeter);
        };
        rafRef.current = window.requestAnimationFrame(tickMeter);
        playSquelchChirp('start', ctx);
      } else {
        playSquelchChirp('start', null);
      }

      const mimeType = getSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      startedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.max(0.3, (Date.now() - startedAtRef.current) / 1000);
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupCapture();

        if (blob.size < 256) return;

        try {
          const audioBase64 = await blobToBase64(blob);
          if (channelRef.current) {
            void channelRef.current.send({
              type: 'broadcast',
              event: 'ptt_audio',
              payload: {
                senderId: session.profile.id,
                senderName: session.profile.display_name,
                audioBase64,
                mimeType: finalMime,
                durationSec: Number(elapsedSec.toFixed(1)),
              } satisfies PttBroadcastPayload,
            });
          }
          await onPersistVoiceRef.current({
            audioBase64,
            mimeType: finalMime,
            durationSec: Number(elapsedSec.toFixed(1)),
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to send voice clip.');
        }
      };

      recorderRef.current = recorder;
      recorder.start(120);
    } catch (err) {
      isTalkingRef.current = false;
      setIsTalking(false);
      cleanupCapture();
      setError(
        err instanceof Error ? err.message : 'Microphone permission denied.',
      );
    }
  }, [cleanupCapture, groupId, session, supported]);

  const stopTalking = useCallback(() => {
    if (!isTalkingRef.current) return;
    isTalkingRef.current = false;
    setIsTalking(false);
    playSquelchChirp('end', audioCtxRef.current);

    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupCapture();
      }
    } else {
      cleanupCapture();
    }
  }, [cleanupCapture]);

  useEffect(() => {
    if (!groupId || !session) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (!radioEnabledRef.current) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      void startTalking();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isTalkingRef.current) {
        e.preventDefault();
        stopTalking();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [groupId, session, startTalking, stopTalking]);

  useEffect(() => {
    return () => {
      isTalkingRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      cleanupCapture();
    };
  }, [cleanupCapture]);

  const toggleRadio = useCallback(() => {
    setRadioEnabled((prev) => {
      const next = !prev;
      if (!next && isTalkingRef.current) {
        stopTalking();
      }
      return next;
    });
  }, [stopTalking]);

  return {
    radioEnabled,
    setRadioEnabled,
    toggleRadio,
    isTalking,
    micLevel,
    incomingSpeaker,
    error,
    supported,
    startTalking,
    stopTalking,
  };
}
