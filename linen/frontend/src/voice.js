// Lightweight voice helpers: Web Speech dictation + MediaRecorder audio capture for Gemini

export function isVoiceSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function isAudioRecordSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined');
}

function pickAudioMimeType() {
  const candidates = [
    'audio/mp4',              // iOS Safari native
    'audio/webm;codecs=opus', // Chrome / Firefox / Edge
    'audio/webm',
    'audio/ogg;codecs=opus',
  ];
  if (typeof MediaRecorder?.isTypeSupported !== 'function') return '';
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read audio clip.'));
    reader.readAsDataURL(blob);
  });
}

export async function startAudioRecorder() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickAudioMimeType();
  const options = mimeType ? { mimeType } : undefined;
  const recorder = new MediaRecorder(stream, options);
  const chunks = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data);
  };

  const cleanupTracks = () => {
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
  };

  recorder.start();

  return {
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanupTracks();
    },
    stop: () =>
      new Promise((resolve, reject) => {
        if (recorder.state === 'inactive') {
          cleanupTracks();
          reject(new Error('Recorder is not active.'));
          return;
        }
        recorder.onstop = async () => {
          cleanupTracks();
          try {
            const actualMime = recorder.mimeType || mimeType || 'audio/mp4';
            const blob = new Blob(chunks, { type: actualMime });
            const base64 = await blobToBase64(blob);
            const objectUrl = URL.createObjectURL(blob);
            resolve({ base64, mimeType: actualMime, objectUrl });
          } catch (err) {
            reject(err);
          }
        };
        recorder.onerror = () => {
          cleanupTracks();
          reject(new Error('Recording failed.'));
        };
        recorder.stop();
      }),
  };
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
