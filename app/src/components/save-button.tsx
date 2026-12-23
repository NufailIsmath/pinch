import { tr } from '@/lib/i18n';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { api } from '@/lib/api';
import { roomFor } from '@/lib/plan';
import { cancelReminder, scheduleExpiryReminder } from '@/hooks/use-sync';
import type { Offer } from '@/lib/types';
import { useApp, useIsSaved } from '@/store/app';
import { useTheme } from '@/theme';
import { Glass } from './glass';
import { Icon } from './icon';
import { Tap } from './pressable';

/** Heart toggle. `floating` puts it on glass (over images); otherwise it's a bare icon. */
export function SaveButton({ offer, size = 36, floating = false }: { offer: Offer; size?: number; floating?: boolean }) {
  const t = useTheme();
  const saved = useIsSaved(offer.id);
  const toggle = useApp((s) => s.toggleSaved);
  const setReminderId = useApp((s) => s.setReminderId);
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    if (saved) scale.value = withSequence(withSpring(1.25, { stiffness: 500 }), withSpring(1));
  }, [saved, scale]);

  const onPress = async () => {
    if (!useApp.getState().saved[offer.id] && !roomFor('saved')) return;
    const existing = useApp.getState().saved[offer.id]?.reminderId;
    const nowSaved = toggle(offer);
    void Haptics.impactAsync(nowSaved ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    if (nowSaved) api.track(offer.id, 'save', useApp.getState().deviceId);
    if (nowSaved && useApp.getState().expiryReminders) {
      setReminderId(offer.id, await scheduleExpiryReminder(offer.title, offer.storeName, offer.validUntil, offer.id));
    } else if (!nowSaved) {
      void cancelReminder(existing);
    }
  };

  const glyph = (
    <Animated.View style={anim}>
      <Icon ios={saved ? 'heart.fill' : 'heart'} android="favorite" size={size * 0.5} color={saved ? t.accent : t.text} />
    </Animated.View>
  );

  return (
    <Tap onPress={onPress} haptic={false} accessibilityLabel={tr(saved ? 'Remove from saved' : 'Save deal')} hitSlop={10}>
      {floating ? (
        <Glass interactive style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>{glyph}</Glass>
      ) : (
        glyph
      )}
    </Tap>
  );
}
