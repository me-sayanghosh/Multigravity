import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: { transcript?: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface VoiceDictationButtonProps {
  disabled?: boolean;
  onTranscript: (text: string) => void;
}

export function VoiceDictationButton({
  disabled = false,
  onTranscript,
}: VoiceDictationButtonProps) {
  const [listening, setListening] = useState(false);
  const [unsupportedNotice, setUnsupportedNotice] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup stop errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const toggleListening = () => {
    if (disabled) return;
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop error
      }
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setUnsupportedNotice(true);
      setTimeout(() => setUnsupportedNotice(false), 2500);
      return;
    }

    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript?.trim();
          if (text) chunks.push(text);
        }
        if (chunks.length > 0) {
          onTranscript(chunks.join(' '));
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  return (
    <div className="mg-popover-anchor">
      <button
        type="button"
        className={`mg-composer-icon-btn mg-voice-btn ${listening ? 'mg-voice-btn--active' : ''}`}
        aria-label={listening ? 'Stop voice dictation' : 'Voice input'}
        aria-pressed={listening}
        title={listening ? 'Listening... Click to stop' : 'Voice dictation'}
        disabled={disabled}
        onClick={toggleListening}
      >
        {listening ? <MicOff size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
      </button>
      {unsupportedNotice && (
        <div className="mg-voice-toast" role="status">
          Voice dictation unavailable in this runtime.
        </div>
      )}
    </div>
  );
}
