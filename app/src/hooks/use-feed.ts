import { tr } from '@/lib/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { rememberOffers } from '@/lib/offer-cache';
import type { Category, Geo, Offer } from '@/lib/types';

export function useFeed(location: Geo | null, categories: Category[], radiusKm: number) {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `${location?.lat.toFixed(3)},${location?.lng.toFixed(3)}|${[...categories].sort().join(',')}|${radiusKm}`;
  const req = useRef(0);

  const load = useCallback(async () => {
    if (!location) return;
    const id = ++req.current;
    setLoading(true);
    setError(null);
    try {
      // A first search of an area runs on the server's worker: ask again until it's done.
      for (let attempt = 0; attempt < 30; attempt++) {
        const res = await api.feed(location, categories, radiusKm);
        if (id !== req.current) return;
        rememberOffers(res.offers);
        setOffers(res.offers);
        if (!res.pending) break;
        // Keep the skeletons up only while there is nothing to show.
        if (res.offers.length) setLoading(false);
        await new Promise((r) => setTimeout(r, 4000));
        if (id !== req.current) return;
      }
    } catch {
      if (id === req.current) setError(tr("Couldn't reach Pinch. Pull to retry."));
    } finally {
      if (id === req.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { offers, loading, error, reload: load };
}
