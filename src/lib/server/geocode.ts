/**
 * Reverse-geocodes lat/lon using free OpenStreetMap Nominatim (with strict 4s timeout).
 * Returns a concise place label (e.g. "BGC, Taguig" or "Makati") or null on failure.
 */
export async function reverseGeocodeLabel(
  lat: number | null | undefined,
  lon: number | null | undefined
): Promise<string | null> {
  if (lat === null || lat === undefined || lon === null || lon === undefined) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=14`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Autometria/1.0 (https://autometria.vercel.app)',
      },
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      address?: {
        suburb?: string;
        neighbourhood?: string;
        city?: string;
        town?: string;
        municipality?: string;
        state?: string;
      };
    };
    const a = json.address;
    if (!a) return null;
    const area = a.suburb ?? a.neighbourhood ?? a.town;
    const city = a.city ?? a.municipality ?? a.state;
    if (area && city && area !== city) return `${area}, ${city}`;
    return city ?? area ?? null;
  } catch {
    return null;
  }
}
