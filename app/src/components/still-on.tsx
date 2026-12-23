import { tr } from '@/lib/i18n';
import * as Haptics from 'expo-haptics';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';
import { View } from 'react-native';
import { Card } from '@/components/glass';
import { Icon } from '@/components/icon';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import { confirmedRecently, endedByCommunity } from '@/lib/community';
import { timeAgo } from '@/lib/format';
import type { Community, Offer, Vote } from '@/lib/types';
import { useApp } from '@/store/app';
import { radius, useTheme } from '@/theme';

const people = (n: number) => tr(n === 1 ? '{n} shopper' : '{n} shoppers', { n });

function summary(c: Community | null | undefined): string {
  if (!c || (!c.valid && !c.ended)) return tr('Been there? One tap tells shoppers nearby.');
  if (endedByCommunity(c)) return tr('{who} say it has ended', { who: people(c.ended) });
  if (confirmedRecently(c)) return tr('Confirmed by {who} · last {time}', { who: people(c.valid), time: timeAgo(c.lastValidAt!) });
  if (c.valid && c.ended) return tr("{valid} say it's on, {ended} say it ended", { valid: c.valid, ended: c.ended });
  return c.valid ? tr('Confirmed by {who}', { who: people(c.valid) }) : tr('{who} says it has ended', { who: people(c.ended) });
}

/** Send a "still on?" answer. Remembered on this phone; the server counts one per person. */
export async function sendVote(offer: Offer, vote: Vote): Promise<Community | null> {
  const s = useApp.getState();
  s.setVote(offer.id, vote);
  try {
    return (await api.feedback(offer.id, vote, s.deviceId)).community;
  } catch {
    return null;
  }
}

/** "Is this deal still on?" with two answers. */
export function StillOn({ offer, onCommunity }: { offer: Offer; onCommunity: (c: Community) => void }) {
  const t = useTheme();
  const mine = useApp((s) => s.votes[offer.id]);

  const answer = async (vote: Vote) => {
    if (mine === vote) return;
    void Haptics.selectionAsync();
    const c = await sendVote(offer, vote);
    if (c) onCommunity(c);
  };

  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text variant="headline">{tr(mine ? 'Thanks for letting people know' : 'Is this deal still on?')}</Text>
        <Text variant="caption" tone="tertiary">{summary(offer.community)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Choice label={tr('Still on')} icon={{ sf: 'checkmark', md: 'check' }} active={mine === 'valid'} onPress={() => void answer('valid')} />
        <Choice label={tr("It's ended")} icon={{ sf: 'xmark', md: 'close' }} active={mine === 'ended'} onPress={() => void answer('ended')} />
      </View>
    </Card>
  );
}

function Choice({ label, icon, active, onPress }: { label: string; icon: { sf: SFSymbol; md: AndroidSymbol }; active: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Tap onPress={onPress} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }}>
      <View
        style={{
          height: 44,
          borderRadius: radius.pill,
          backgroundColor: active ? t.ink : t.fill,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}>
        <Icon ios={icon.sf} android={icon.md} size={15} color={active ? t.canvas : t.text} weight="semibold" />
        <Text variant="headline" tone={active ? 'inverse' : 'primary'} style={{ fontSize: 15 }}>{label}</Text>
      </View>
    </Tap>
  );
}
