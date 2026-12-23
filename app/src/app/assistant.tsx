import { tr } from '@/lib/i18n';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/chips';
import { Button } from '@/components/button';
import { Glass } from '@/components/glass';
import { Icon } from '@/components/icon';
import { MicOrb } from '@/components/mic-orb';
import { OfferRow } from '@/components/offer-card';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { useVoice } from '@/hooks/use-voice';
import { api, ApiError } from '@/lib/api';
import { refreshPlan, showPro, watch } from '@/lib/plan';
import { rememberOffers } from '@/lib/offer-cache';
import type { Intent, Offer } from '@/lib/types';
import { useApp } from '@/store/app';
import { categoryMeta, useTheme } from '@/theme';

type Turn = { id: number; query: string; status: 'loading' | 'done' | 'error'; reply?: string; intent?: Intent; offers?: Offer[]; searching?: boolean; upgrade?: boolean };

const SUGGESTIONS = [
  'Groceries with offers near me',
  'Cheap lunch deals nearby',
  'Pizza offers tonight',
  'Coffee deals within 1 km',
  'Fashion sales this week',
  'Pharmacy discounts',
];

function WatchSuggestion({ intent }: { intent: Intent }) {
  const watchlist = useApp((s) => s.watchlist);
  const label = intent.keywords[0] ?? tr(categoryMeta[intent.categories[0]].label);
  const kind = intent.keywords[0] ? 'product' : 'category';
  const already = watchlist.some((w) => w.label.toLowerCase() === label.toLowerCase());
  return (
    <Button
      kind="secondary"
      disabled={already}
      icon={already ? { sf: 'checkmark', md: 'check' } : { sf: 'bell', md: 'notifications_none' }}
      label={tr(already ? 'Watching {name}' : 'Notify me about {label} deals', { name: label, label })}
      style={{ alignSelf: 'flex-start', marginTop: 4 }}
      onPress={() => {
        if (!watch({ kind, label, category: kind === 'category' ? intent.categories[0] : undefined })) return;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }}
    />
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
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const ask = async (q: string) => {
    const query = q.trim();
    if (!query) return;
    setText('');
    pushQuery(query);
    const id = nextId.current++;
    setTurns((ts) => [...ts, { id, query, status: 'loading' }]);
    if (!location) {
      setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, status: 'error', reply: tr('I need your location first — enable it on the Discover tab.') } : x)));
      return;
    }
    const update = (patch: Partial<Turn>) => setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try {
      const res = await api.ask(query, location, radiusKm, useApp.getState().deviceId);
      rememberOffers(res.offers);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      update({ status: 'done', reply: res.reply, intent: res.intent, offers: res.offers, searching: res.pending });
      void refreshPlan();
      // The web search runs on the server's worker; collect what it finds.
      for (let attempt = 0, pending = res.pending; pending && attempt < 30 && alive.current; attempt++) {
        await new Promise((r) => setTimeout(r, 3000));
        const more = await api.askResults(res.intent, location).catch(() => null);
        if (!more) continue;
        pending = more.pending;
        rememberOffers(more.offers);
        update({ offers: more.offers, searching: pending });
      }
      update({ searching: false });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'search_limit') update({ status: 'error', reply: tr("You've used today's free searches."), upgrade: true });
      else update({ status: 'error', reply: tr("I couldn't reach the deal hunter. Check your connection and try again.") });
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
      <View style={{ flex: 1, backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }}>
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 16 }} keyboardShouldPersistTaps="handled">
          <Text variant="title">{tr('What are you looking for?')}</Text>

          {empty ? (
            <Animated.View entering={FadeIn} style={{ gap: 14 }}>
              <Text tone="secondary" style={{ lineHeight: 21 }}>
                {tr('Say it like you would to a friend. Pinch checks stores, flyers and social posts nearby and brings back the deals.')}
              </Text>
              <Text variant="overline" tone="tertiary" style={{ marginTop: 6 }}>{tr('Try')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SUGGESTIONS.map((s) => <Chip key={s} label={tr(s)} onPress={() => void ask(tr(s))} />)}
              </View>
              {recent.length ? (
                <>
                  <Text variant="overline" tone="tertiary" style={{ marginTop: 6 }}>{tr('Recent')}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {recent.map((s) => <Chip key={s} label={s} icon={{ sf: 'clock.arrow.circlepath', md: 'history' }} onPress={() => void ask(s)} />)}
                  </View>
                </>
              ) : null}
            </Animated.View>
          ) : null}

          {turns.map((turn) => (
            <View key={turn.id} style={{ gap: 10 }}>
              <Animated.View entering={FadeInUp.springify()} style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: t.ink, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Text tone="inverse">{turn.query}</Text>
              </Animated.View>
              {turn.status === 'loading' ? (
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}>
                  <ActivityIndicator color={t.textSecondary} />
                  <Text tone="secondary">{tr('Checking stores and social posts nearby…')}</Text>
                </View>
              ) : (
                <Animated.View entering={FadeInDown.springify()} style={{ gap: 10 }}>
                  <View>
                    <Text style={{ fontSize: 16, lineHeight: 22 }}>{turn.reply}</Text>
                    {turn.offers ? (
                      <Text variant="caption" tone="tertiary" style={{ marginTop: 4 }}>
                        {tr('{n} deals within {km} km', { n: turn.offers.length, km: turn.intent?.radiusKm ?? radiusKm })}
                      </Text>
                    ) : null}
                  </View>
                  <View>
                    {turn.offers?.slice(0, 12).map((o, i, arr) => <OfferRow key={o.id} offer={o} divider={i < arr.length - 1} />)}
                  </View>
                  {turn.searching ? (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      <ActivityIndicator color={t.textSecondary} />
                      <Text tone="secondary">{tr('Checking stores and social posts nearby…')}</Text>
                    </View>
                  ) : null}
                  {turn.upgrade ? <Button label={tr('See Pinch Pro')} style={{ alignSelf: 'flex-start' }} onPress={() => showPro('search')} /> : null}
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
              <Text tone="secondary" style={{ textAlign: 'center' }}>
                {voice.error ?? (voice.transcript || tr('Listening… tell me what you need'))}
              </Text>
            </Animated.View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Glass style={{ flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6 }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={tr('What are you looking for?')}
                placeholderTextColor={t.textTertiary}
                returnKeyType="search"
                onSubmitEditing={() => void ask(text)}
                style={{ flex: 1, color: t.text, fontSize: 16 }}
                accessibilityLabel={tr('Ask Pinch')}
              />
              {text.trim() ? (
                <Tap onPress={() => void ask(text)} accessibilityLabel={tr('Send')}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon ios="arrow.up" android="arrow_upward" size={18} color={t.canvas} />
                  </View>
                </Tap>
              ) : null}
            </Glass>
            <MicOrb listening={voice.listening} size={52} onPress={() => (voice.listening ? voice.stop() : void voice.start())} />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
