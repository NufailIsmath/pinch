import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/chips';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { MicOrb } from '@/components/mic-orb';
import { OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { useVoice } from '@/hooks/use-voice';
import { api } from '@/lib/api';
import { rememberOffers } from '@/lib/offer-cache';
import type { Intent, Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, radius, useTheme } from '@/theme';

type Turn = { id: number; query: string; status: 'loading' | 'done' | 'error'; reply?: string; intent?: Intent; offers?: Offer[] };

const SUGGESTIONS = [
  'Groceries with offers near me',
  'Lunch deals under $10',
  'Pizza offers tonight',
  'Coffee deals within 1 km',
  'Fashion sales this week',
  'Pharmacy discounts',
];

function WatchSuggestion({ intent }: { intent: Intent }) {
  const t = useTheme();
  const addWatch = useApp((s) => s.addWatch);
  const watchlist = useApp((s) => s.watchlist);
  const label = intent.keywords[0] ?? categoryMeta[intent.categories[0]].label;
  const kind = intent.keywords[0] ? 'product' : 'category';
  const already = watchlist.some((w) => w.label.toLowerCase() === label.toLowerCase());
  return (
    <Tap
      disabled={already}
      onPress={() => {
        addWatch({ kind, label, category: kind === 'category' ? intent.categories[0] : undefined });
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }}>
      <Glass radius={radius.pill} interactive style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9 }}>
        <Icon ios={already ? 'checkmark.circle.fill' : 'bell.badge.fill'} android={already ? 'check_circle' : 'notifications_active'} size={16} color={already ? t.savings : t.accent} />
        <Text variant="caption" style={{ fontWeight: '700', fontSize: 13 }}>{already ? `Watching "${label}"` : `Alert me about new "${label}" deals`}</Text>
      </Glass>
    </Tap>
  );
}

export default function Assistant() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ voice?: string; q?: string }>();
  const location = useApp((s) => s.location);
  const radiusKm = useApp((s) => s.radiusKm);
  const recent = useApp((s) => s.recentQueries);
  const pushQuery = useApp((s) => s.pushQuery);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const nextId = useRef(1);

  const ask = async (q: string) => {
    const query = q.trim();
    if (!query) return;
    setText('');
    pushQuery(query);
    const id = nextId.current++;
    setTurns((ts) => [...ts, { id, query, status: 'loading' }]);
    if (!location) {
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: 'error', reply: 'I need your location first — enable it on the Discover tab.' } : x)));
      return;
    }
    try {
      const res = await api.ask(query, location, radiusKm);
      rememberOffers(res.offers);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: 'done', reply: res.reply, intent: res.intent, offers: res.offers } : x)));
    } catch {
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: 'error', reply: "I couldn't reach the deal hunter. Check your connection and try again." } : x)));
    }
  };

  const voice = useVoice((final) => void ask(final));

  useEffect(() => {
    if (params.voice === '1') void voice.start();
    else if (params.q) void ask(params.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
  }, [turns]);

  const empty = turns.length === 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ flex: 1, backgroundColor: Platform.OS === 'android' ? t.background : 'transparent' }}>
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 16 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon ios="sparkles" android="auto_awesome" size={22} color={t.accent} />
            <Text variant="title">Ask Pinch</Text>
          </View>

          {empty ? (
            <Animated.View entering={FadeIn} style={{ gap: 14 }}>
              <Text tone="secondary">
                Just say what you need — "I'm looking to buy groceries, get me places with offers" — and Pinch hunts the web and social media for you.
              </Text>
              <Text variant="caption" tone="tertiary" style={{ textTransform: 'uppercase', letterSpacing: 1 }}>Try</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SUGGESTIONS.map((s) => <Chip key={s} label={s} onPress={() => void ask(s)} />)}
              </View>
              {recent.length ? (
                <>
                  <Text variant="caption" tone="tertiary" style={{ textTransform: 'uppercase', letterSpacing: 1, marginTop: 6 }}>Recent</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {recent.map((s) => <Chip key={s} label={s} emoji="🕘" onPress={() => void ask(s)} />)}
                  </View>
                </>
              ) : null}
            </Animated.View>
          ) : null}

          {turns.map((turn) => (
            <View key={turn.id} style={{ gap: 10 }}>
              <Animated.View entering={FadeInUp.springify()} style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: t.accent, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text tone="inverse">{turn.query}</Text>
              </Animated.View>
              {turn.status === 'loading' ? (
                <Glass radius={20} style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 }}>
                  <ActivityIndicator color={t.accent} />
                  <Text tone="secondary">Hunting deals across the web & socials…</Text>
                </Glass>
              ) : (
                <Animated.View entering={FadeInDown.springify()} style={{ gap: 10 }}>
                  <Glass radius={20} style={{ alignSelf: 'flex-start', maxWidth: '90%', paddingHorizontal: 14, paddingVertical: 10 }}>
                    <Text>{turn.reply}</Text>
                    {turn.offers ? (
                      <Text variant="caption" tone="secondary" style={{ marginTop: 4 }}>
                        {turn.offers.length} deal{turn.offers.length === 1 ? '' : 's'} within {turn.intent?.radiusKm ?? radiusKm} km
                      </Text>
                    ) : null}
                  </Glass>
                  {turn.offers?.slice(0, 12).map((o) => <OfferRow key={o.id} offer={o} />)}
                  {turn.intent ? <WatchSuggestion intent={turn.intent} /> : null}
                </Animated.View>
              )}
            </View>
          ))}
        </ScrollView>

        {/* Composer */}
        <View style={{ paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 12), paddingTop: 8, gap: 8 }}>
          {voice.listening || voice.error ? (
            <Animated.View entering={FadeIn} style={{ alignItems: 'center' }}>
              <Text tone={voice.error ? 'accent' : 'secondary'} style={{ textAlign: 'center' }}>
                {voice.error ?? (voice.transcript || 'Listening… tell me what you need')}
              </Text>
            </Animated.View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Glass radius={radius.pill} style={{ flex: 1, height: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6 }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="What are you looking for?"
                placeholderTextColor={t.textTertiary}
                returnKeyType="search"
                onSubmitEditing={() => void ask(text)}
                style={{ flex: 1, color: t.text, fontSize: 16 }}
                accessibilityLabel="Ask Pinch"
              />
              {text.trim() ? (
                <Tap onPress={() => void ask(text)} accessibilityLabel="Send">
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon ios="arrow.up" android="arrow_upward" size={20} color="#fff" />
                  </View>
                </Tap>
              ) : null}
            </Glass>
            <MicOrb listening={voice.listening} size={54} onPress={() => (voice.listening ? voice.stop() : void voice.start())} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
