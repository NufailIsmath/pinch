import { tr } from '@/lib/i18n';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useApp } from '@/store/app';

// Apple's recogniser knows Tamil as ta-IN; which languages work depends on the phone.
const LOCALES = { en: 'en-US', si: 'si-LK', ta: Platform.OS === 'ios' ? 'ta-IN' : 'ta-LK' } as const;

/** Push-to-talk speech recognition with live transcript. */
export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef('');
  const delivered = useRef(false);

  useSpeechRecognitionEvent('start', () => {
    setListening(true);
    delivered.current = false;
  });
  useSpeechRecognitionEvent('end', () => {
    setListening(false);
    if (!delivered.current && latest.current.trim()) {
      delivered.current = true;
      onFinal(latest.current.trim());
    }
  });
  useSpeechRecognitionEvent('result', (e) => {
    const text = e.results[0]?.transcript ?? '';
    latest.current = text;
    setTranscript(text);
    if (e.isFinal && text.trim() && !delivered.current) {
      delivered.current = true;
      onFinal(text.trim());
    }
  });
  useSpeechRecognitionEvent('error', (e) => {
    setListening(false);
    if (e.error === 'language-not-supported') setError(tr("This phone can't recognise that language. Type instead, or change it in Settings."));
    else if (e.error !== 'aborted' && e.error !== 'no-speech') setError(e.message || tr('Voice is unavailable right now'));
  });

  const start = useCallback(async () => {
    setError(null);
    setTranscript('');
    latest.current = '';
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        setError(tr('Allow microphone & speech access in Settings to talk to Pinch.'));
        return;
      }
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      ExpoSpeechRecognitionModule.start({
        lang: LOCALES[useApp.getState().lang],
        interimResults: true,
        continuous: false,
        addsPunctuation: true,
        contextualStrings: ['groceries', 'offers', 'promotions', 'deals', 'discount', 'near me', 'restaurants', 'buy one get one'],
      });
    } catch {
      setError(tr('Voice is unavailable on this device.'));
    }
  }, []);

  const stop = useCallback(() => ExpoSpeechRecognitionModule.stop(), []);

  return { listening, transcript, error, start, stop };
}
