import { COPILOT_FUNCTION_DECLARATIONS } from './copilotTools';

export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;
const CHUNK_SAMPLES_16K = 1600; // 100ms at 16kHz
const IDLE_TIMEOUT_MS = 110_000; // Avoid 120s server 1008 idle timeout

export type GeminiLiveVoiceState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'tool'
  | 'error'
  | 'closed';

export interface GeminiLiveVoiceOptions {
  token: string;
  wsUrl: string;
  systemPrompt: string;
  voiceName?: string;
  model?: string;
  playbackContext?: AudioContext | null;
  onStateChange?: (state: GeminiLiveVoiceState) => void;
  onMicLevel?: (level: number) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onToolCall?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  onError?: (error: Error) => void;
  onGoAway?: (timeLeft?: string) => void;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(i * 2, int16, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(byteLength / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  outputRate: number,
): Float32Array {
  if (buffer.length === 0 || outputRate <= 0 || inputRate <= 0) {
    return new Float32Array(0);
  }
  if (outputRate >= inputRate) {
    return buffer;
  }
  const ratio = inputRate / outputRate;
  const newLength = Math.floor(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.min(
      buffer.length,
      Math.round((offsetResult + 1) * ratio),
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length) * 3.2);
}

/**
 * Must be called synchronously inside a user tap/click handler on iOS Safari / WKWebView
 * so Web Audio playback stays unlocked across async token fetch & WebSocket setup.
 */
export function unlockLivePlaybackContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx: AudioContext;
  try {
    ctx = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
  } catch {
    ctx = new AudioCtx();
  }

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || LIVE_OUTPUT_SAMPLE_RATE);
    const src = ctx.createBufferSource();
    src.buffer = silentBuffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore autoplay-policy restrictions in headless/restricted environments
  }

  return ctx;
}

const WORKLET_PROCESSOR_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(new Float32Array(input[0]));
    }
    return true;
  }
}
registerProcessor('alpinesync-pcm-capture', PcmCaptureProcessor);
`;

interface ServerPart {
  text?: string;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
}

interface ServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: ServerPart[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    turnComplete?: boolean;
    interrupted?: boolean;
  };
  toolCall?: {
    functionCalls?: Array<{
      id?: string;
      name: string;
      args?: Record<string, unknown>;
    }>;
  };
  goAway?: {
    timeLeft?: string;
  };
}

export class GeminiLiveVoiceSession {
  private readonly options: GeminiLiveVoiceOptions;
  private ws: WebSocket | null = null;
  private setupComplete = false;
  private muted = false;
  private closed = false;
  private state: GeminiLiveVoiceState = 'idle';

  private captureCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private silentSinkNode: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private pcmAccum: number[] = [];

  private playbackCtx: AudioContext | null = null;
  private nextPlayTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: GeminiLiveVoiceOptions) {
    this.options = options;
    this.playbackCtx = options.playbackContext ?? null;
  }

  getState(): GeminiLiveVoiceState {
    return this.state;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private setState(next: GeminiLiveVoiceState): void {
    if (this.state === next) return;
    this.state = next;
    this.options.onStateChange?.(next);
  }

  private resetIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    if (this.closed) return;
    this.idleTimer = setTimeout(() => {
      this.disconnect();
    }, IDLE_TIMEOUT_MS);
  }

  async connect(): Promise<void> {
    if (this.ws || this.closed) return;
    this.setState('connecting');

    const { token, wsUrl, systemPrompt, voiceName = 'Aoede', model = 'models/gemini-4-live' } =
      this.options;
    const fullModel = model.startsWith('models/') ? model : `models/${model}`;
    const sep = wsUrl.includes('?') ? '&' : '?';
    const endpoint = `${wsUrl}${sep}access_token=${encodeURIComponent(token)}`;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(endpoint);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.resetIdleTimer();
        const setupPayload = {
          setup: {
            model: fullModel,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName,
                  },
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            tools: [
              {
                functionDeclarations: COPILOT_FUNCTION_DECLARATIONS,
              },
            ],
          },
        };
        ws.send(JSON.stringify(setupPayload));
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (event) => {
        void this.handleRawMessage(event.data);
      };

      ws.onerror = () => {
        const err = new Error('Gemini Live WebSocket connection error');
        this.options.onError?.(err);
        this.setState('error');
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      ws.onclose = () => {
        this.cleanupAudioAndTimers();
        this.ws = null;
        if (!this.closed) {
          this.closed = true;
          this.setState('closed');
        }
      };
    });
  }

  private async handleRawMessage(raw: unknown): Promise<void> {
    this.resetIdleTimer();
    let text: string;
    if (typeof raw === 'string') {
      text = raw;
    } else if (raw instanceof Blob) {
      text = await raw.text();
    } else if (raw instanceof ArrayBuffer) {
      text = new TextDecoder().decode(raw);
    } else {
      return;
    }

    let msg: ServerMessage;
    try {
      msg = JSON.parse(text) as ServerMessage;
    } catch {
      return;
    }

    if (msg.setupComplete !== undefined && !this.setupComplete) {
      this.setupComplete = true;
      this.setState('listening');
      await this.startMicCapture().catch((err) => {
        this.options.onError?.(err instanceof Error ? err : new Error(String(err)));
        this.setState('error');
      });
    }

    if (msg.goAway) {
      this.options.onGoAway?.(msg.goAway.timeLeft);
    }

    if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0) {
      await this.handleToolCalls(msg.toolCall.functionCalls);
    }

    const sc = msg.serverContent;
    if (sc) {
      if (sc.interrupted === true) {
        this.stopPlaybackQueue();
        this.setState('listening');
      }

      if (sc.inputTranscription?.text) {
        this.options.onInputTranscript?.(sc.inputTranscription.text);
      }

      if (sc.outputTranscription?.text) {
        this.options.onOutputTranscript?.(sc.outputTranscription.text);
      }

      const parts = sc.modelTurn?.parts ?? [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          this.setState('speaking');
          this.enqueuePcm24k(part.inlineData.data);
        }
        if (part.text) {
          this.options.onOutputTranscript?.(part.text);
        }
      }

      if (sc.turnComplete) {
        this.options.onTurnComplete?.();
        if (this.activeSources.size === 0 && !this.closed) {
          this.setState('listening');
        }
      }
    }
  }

  private async handleToolCalls(
    calls: Array<{ id?: string; name: string; args?: Record<string, unknown> }>,
  ): Promise<void> {
    this.setState('tool');
    const functionResponses: Array<{
      id?: string;
      name: string;
      response: { result: unknown };
    }> = [];

    for (const call of calls) {
      try {
        const result = this.options.onToolCall
          ? await this.options.onToolCall(call.name, call.args ?? {})
          : { ok: true };
        functionResponses.push({
          id: call.id,
          name: call.name,
          response: { result },
        });
      } catch (err) {
        functionResponses.push({
          id: call.id,
          name: call.name,
          response: {
            result: {
              error: err instanceof Error ? err.message : String(err),
            },
          },
        });
      }
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.resetIdleTimer();
      this.ws.send(
        JSON.stringify({
          toolResponse: {
            functionResponses,
          },
        }),
      );
    }
    if (!this.closed) {
      this.setState('listening');
    }
  }

  private async startMicCapture(): Promise<void> {
    if (this.closed || !this.setupComplete) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.mediaStream = stream;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.captureCtx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    this.sourceNode = source;
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;
    silentSink.connect(ctx.destination);
    this.silentSinkNode = silentSink;
    const inputRate = ctx.sampleRate;

    if (ctx.audioWorklet && typeof Blob !== 'undefined') {
      try {
        const blob = new Blob([WORKLET_PROCESSOR_CODE], {
          type: 'application/javascript',
        });
        const url = URL.createObjectURL(blob);
        this.workletBlobUrl = url;
        await ctx.audioWorklet.addModule(url);
        const worklet = new AudioWorkletNode(ctx, 'alpinesync-pcm-capture');
        worklet.port.onmessage = (e: MessageEvent<Float32Array>) => {
          this.handleMicSamples(e.data, inputRate);
        };
        source.connect(worklet);
        worklet.connect(silentSink);
        this.workletNode = worklet;
        return;
      } catch {
        // Fallback to ScriptProcessorNode below
      }
    }

    const processor = ctx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (ev) => {
      const channelData = ev.inputBuffer.getChannelData(0);
      this.handleMicSamples(new Float32Array(channelData), inputRate);
    };
    source.connect(processor);
    processor.connect(silentSink);
    this.scriptNode = processor;
  }

  private handleMicSamples(samples: Float32Array, inputRate: number): void {
    if (this.closed || !this.setupComplete) return;
    if (this.muted) {
      this.options.onMicLevel?.(0);
      return;
    }

    this.options.onMicLevel?.(computeRms(samples));
    const resampled = downsampleBuffer(samples, inputRate, LIVE_INPUT_SAMPLE_RATE);
    for (let i = 0; i < resampled.length; i += 1) {
      this.pcmAccum.push(resampled[i]);
    }

    while (this.pcmAccum.length >= CHUNK_SAMPLES_16K) {
      const chunk = new Float32Array(this.pcmAccum.splice(0, CHUNK_SAMPLES_16K));
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.resetIdleTimer();
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                mimeType: 'audio/pcm;rate=16000',
                data: float32ToPcm16Base64(chunk),
              },
            },
          }),
        );
      }
    }
  }

  private ensurePlaybackContext(): AudioContext {
    if (!this.playbackCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.playbackCtx = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume();
    }
    return this.playbackCtx;
  }

  private enqueuePcm24k(base64: string): void {
    if (this.closed) return;
    const samples = pcm16Base64ToFloat32(base64);
    if (samples.length === 0) return;

    const ctx = this.ensurePlaybackContext();
    const audioBuffer = ctx.createBuffer(1, samples.length, LIVE_OUTPUT_SAMPLE_RATE);
    audioBuffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.closed && this.state === 'speaking') {
        this.setState('listening');
      }
    };
    source.start(startAt);
  }

  private stopPlaybackQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
      src.disconnect();
    }
    this.activeSources.clear();
    this.nextPlayTime = this.playbackCtx ? this.playbackCtx.currentTime : 0;
  }

  sendText(text: string): void {
    const trimmed = text.trim();
    if (!trimmed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.resetIdleTimer();
    this.ws.send(
      JSON.stringify({
        realtimeInput: {
          text: trimmed,
        },
      }),
    );
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    if (muted) {
      this.pcmAccum = [];
      this.options.onMicLevel?.(0);
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              audioStreamEnd: true,
            },
          }),
        );
      }
    }
  }

  private cleanupAudioAndTimers(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    this.stopPlaybackQueue();

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
      this.scriptNode = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.silentSinkNode) {
      this.silentSinkNode.disconnect();
      this.silentSinkNode = null;
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.captureCtx) {
      void this.captureCtx.close().catch(() => {});
      this.captureCtx = null;
    }
    if (this.playbackCtx) {
      void this.playbackCtx.close().catch(() => {});
      this.playbackCtx = null;
    }
    this.pcmAccum = [];
  }

  disconnect(): void {
    if (this.closed) return;
    this.closed = true;
    this.cleanupAudioAndTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client closed session');
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
    this.setState('closed');
  }
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export interface BrowserSpeechVoiceFallbackOptions {
  onTranscript: (text: string, isFinal: boolean) => void;
  onStateChange?: (state: GeminiLiveVoiceState) => void;
  onError?: (error: Error) => void;
}

export class BrowserSpeechVoiceFallback {
  private readonly options: BrowserSpeechVoiceFallbackOptions;
  private recognition: BrowserSpeechRecognition | null = null;
  private active = false;
  private muted = false;

  constructor(options: BrowserSpeechVoiceFallbackOptions) {
    this.options = options;
  }

  static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const win = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }

  start(): void {
    if (this.active) return;
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      const err = new Error('Browser SpeechRecognition is not supported');
      this.options.onError?.(err);
      this.options.onStateChange?.('error');
      return;
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (ev) => {
      if (this.muted) return;
      const last = ev.results[ev.results.length - 1];
      if (!last) return;
      const transcript = last[0]?.transcript?.trim() ?? '';
      if (transcript) {
        this.options.onTranscript(transcript, last.isFinal);
      }
    };
    rec.onerror = (ev) => {
      this.options.onError?.(new Error(ev.error || 'Speech recognition error'));
    };
    rec.onend = () => {
      if (this.active && !this.muted) {
        try {
          rec.start();
        } catch {
          this.active = false;
          this.options.onStateChange?.('closed');
        }
      }
    };

    this.recognition = rec;
    this.active = true;
    this.options.onStateChange?.('listening');
    rec.start();
  }

  speak(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.03;
    utterance.onstart = () => this.options.onStateChange?.('speaking');
    utterance.onend = () => {
      if (this.active) this.options.onStateChange?.('listening');
    };
    window.speechSynthesis.speak(utterance);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.recognition || !this.active) return;
    if (muted) {
      this.recognition.stop();
    } else {
      try {
        this.recognition.start();
      } catch {
        // Already running
      }
    }
  }

  stop(): void {
    this.active = false;
    if (this.recognition) {
      this.recognition.onend = null;
      try {
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.options.onStateChange?.('closed');
  }
}
