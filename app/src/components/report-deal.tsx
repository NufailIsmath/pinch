import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { Chip } from '@/components/chips';
import { Tap } from '@/components/pressable';
import { Text } from '@/components/text';
import { api } from '@/lib/api';
import type { ReportReason } from '@/lib/types';
import { useApp } from '@/store/app';

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'wrong', label: 'Wrong details' },
  { value: 'scam', label: 'Looks like a scam' },
  { value: 'offensive', label: 'Offensive' },
  { value: 'other', label: 'Something else' },
];

/** A quiet "Report this deal" link that opens into a few reasons. */
export function ReportDeal({ offerId }: { offerId: string }) {
  const [state, setState] = useState<'closed' | 'open' | 'sent' | 'failed'>('closed');
  const send = async (reason: ReportReason) => {
    try {
      await api.report(offerId, reason, useApp.getState().deviceId);
      setState('sent');
    } catch {
      setState('failed');
    }
  };
  if (state === 'sent') return <Text variant="caption" tone="tertiary">{tr("Thanks. We'll take a look.")}</Text>;
  return (
    <View style={{ gap: 10 }}>
      <Tap onPress={() => setState(state === 'closed' ? 'open' : 'closed')} accessibilityRole="button" accessibilityLabel={tr('Report this deal')}>
        <Text variant="caption" tone="tertiary" style={{ textDecorationLine: 'underline' }}>{tr('Report this deal')}</Text>
      </Tap>
      {state === 'open' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REASONS.map((r) => (
            <Chip key={r.value} label={tr(r.label)} active={false} onPress={() => void send(r.value)} />
          ))}
        </View>
      ) : null}
      {state === 'failed' ? <Text variant="caption" tone="accent">{tr("Couldn't send that. Try again later.")}</Text> : null}
    </View>
  );
}
