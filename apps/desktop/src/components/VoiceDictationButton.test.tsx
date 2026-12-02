import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getSpeechRecognitionCtor, VoiceDictationButton } from './VoiceDictationButton';

describe('VoiceDictationButton', () => {
  it('renders microphone button with accessible state and handles missing SpeechRecognition gracefully', () => {
    expect(getSpeechRecognitionCtor()).toBeNull();
    const html = renderToStaticMarkup(<VoiceDictationButton onTranscript={() => {}} />);
    expect(html).toContain('aria-label="Voice input"');
    expect(html).toContain('aria-pressed="false"');
  });
});
