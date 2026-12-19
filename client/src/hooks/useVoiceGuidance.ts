import { useCallback, useEffect, useState } from 'react';

export function useVoiceGuidance() {
  const [enabled, setEnabled] = useState(false);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stop = useCallback(() => {
    if (supported) {
      window.speechSynthesis.cancel();
    }
  }, [supported]);

  const speakImmediate = useCallback(
    (text: string) => {
      if (!supported || !text.trim()) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.96;
        utterance.pitch = 1.0;
        utterance.lang = 'en-US';
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore browser speech synthesis blocks
      }
    },
    [supported],
  );

  const speak = useCallback(
    (text: string) => {
      if (!enabled) return;
      speakImmediate(text);
    },
    [enabled, speakImmediate],
  );

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      if (!next && supported) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  }, [supported]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return { enabled, supported, setEnabled, toggle, speak, speakImmediate, stop };
}
