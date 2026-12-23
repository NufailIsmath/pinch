import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView } from 'react-native';
import { ReportDeal } from '@/components/report-deal';
import { StillOn } from '@/components/still-on';
import { Text } from '@/components/text';
import { cachedOffer } from '@/lib/offer-cache';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme';

/** "Still on?" and "Report", straight from a deal card. */
export default function Feedback() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const savedOffer = useApp((s) => s.saved[id]?.offer);
  const [offer, setOffer] = useState(() => cachedOffer(id) ?? savedOffer);
  return (
    <ScrollView style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : t.background }} contentContainerStyle={{ padding: 20, paddingTop: 28, gap: 16 }}>
      {offer ? (
        <>
          <Text variant="headline" numberOfLines={2}>{offer.title}</Text>
          <StillOn offer={offer} onCommunity={(community) => setOffer({ ...offer, community })} />
        </>
      ) : null}
      <ReportDeal offerId={id} />
    </ScrollView>
  );
}
