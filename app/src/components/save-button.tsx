import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { cancelReminder, scheduleExpiryReminder } from '@/hooks/use-sync';
import type { Offer } from '@/lib/types';
import { useApp, useIsSaved } from '@/store/app';
import { Glass } from './glass';
import { Icon } from './icon';
import { Tap } from './pressable';
import { useTheme } from '@/theme';

export function SaveButton({ offer, size = 36, onArt = true }: { offer: Offer; size?: number; onArt?: boolean }) {
  const t = useTheme();
  const saved = useIsSaved(offer.id);
  const toggle = useApp((s) => s.toggleSaved);
  const setReminderId = useApp((s) => s.setReminderId);
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    if (saved) scale.value = withSequence(withSpring(1.35, { stiffness: 500 }), withSpring(1));
  }, [saved, scale]);

  const onPress = async () => {
    const existing = useApp.getState().saved[offer.id]?.reminderId;
    const nowSaved = toggle(offer);
    void Haptics.notificationAsync(nowSaved ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    if (nowSaved && useApp.getState().expiryReminders) {
      setReminderId(offer.id, await scheduleExpiryReminder(offer.title, offer.storeName, offer.validUntil, offer.id));
    } else if (!nowSaved) {
      void cancelReminder(existing);
    }
  };

  return (
    <Tap onPress={onPress} haptic={false} accessibilityLabel={saved ? 'Remove from saved' : 'Save deal'} hitSlop={8}>
      <Glass radius={size / 2} interactive style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={anim}>
          <Icon ios={saved ? 'heart.fill' : 'heart'} android="favorite" size={size * 0.5} color={saved ? '#FF3D71' : onArt ? '#fff' : t.textSecondary} />
        </Animated.View>
      </Glass>
    </Tap>
  );
}
