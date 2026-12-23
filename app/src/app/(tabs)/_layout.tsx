import { tr } from '@/lib/i18n';
import { NativeTabs } from 'expo-router/native-tabs';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

/** Native tab bar — renders as Liquid Glass on iOS 26, Material 3 on Android. */
export default function TabsLayout() {
  const t = useTheme();
  useApp((s) => s.lang); // tab labels follow the language
  const savedCount = useApp((s) => Object.keys(s.saved).length);
  return (
    <NativeTabs tintColor={t.ink} minimizeBehavior="onScrollDown" labelStyle={{ selected: { color: t.ink } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{tr('Discover')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="nearby">
        <NativeTabs.Trigger.Label>{tr('Nearby')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'location', selected: 'location.fill' }} md="near_me" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="saved">
        <NativeTabs.Trigger.Label>{tr('Saved')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'heart', selected: 'heart.fill' }} md="favorite" />
        {savedCount > 0 ? <NativeTabs.Trigger.Badge>{String(savedCount)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="alerts">
        <NativeTabs.Trigger.Label>{tr('Alerts')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} md="notifications" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
