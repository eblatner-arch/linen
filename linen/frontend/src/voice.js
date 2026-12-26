// Lightweight Web Speech API helper for hands-free capture (zero dependencies)

export function isVoiceSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startVoiceCapture({ onTranscript, onEnd, onError } = {}) {
  if (!isVoiceSupported()) {
    onError?.('Voice dictation is not supported in this browser.');
    return null;
  }
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SpeechRec();
  rec.lang = 'en-US';
  rec.interimResults = false;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  rec.onresult = (event) => {
    const pieces = [];
    for (let i = 0; i < event.results.length; i += 1) {
      const txt = event.results[i]?.[0]?.transcript?.trim();
      if (txt) pieces.push(txt);
    }
    const text = pieces.join(' ').trim();
    if (text) onTranscript?.(text);
  };

  rec.onerror = (event) => {
    if (event.error !== 'aborted' && event.error !== 'no-speech') {
      onError?.('Could not hear that — try again.');
    }
  };

  rec.onend = () => {
    onEnd?.();
  };

  try {
    rec.start();
    return rec;
  } catch {
    onError?.('Microphone unavailable right now.');
    onEnd?.();
    return null;
  }
}
