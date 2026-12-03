export const MEDIA_CATEGORIES = [
  { key: 'movies', label: 'Movies' },
  { key: 'series', label: 'Series' },
  { key: 'anime', label: 'Anime' },
  { key: 'k-dramas', label: 'K-Drama' },
  { key: 'c-dramas', label: 'C-Drama' },
  { key: 'j-dramas', label: 'J-Drama' },
] as const;

export type MediaCategory = (typeof MEDIA_CATEGORIES)[number]['key'];

const categoryAliases: Record<MediaCategory, readonly string[]> = {
  movies: ['movies'],
  series: ['series', 'tv-shows', 'tv-series', 'western-series'],
  anime: ['anime', 'animation'],
  'k-dramas': ['k-dramas', 'k-drama'],
  'c-dramas': ['c-dramas', 'c-drama'],
  'j-dramas': ['j-dramas', 'j-drama'],
};

export function canonicalMediaCategory(value: string): MediaCategory | undefined {
  const normalized = value.toLowerCase();
  return MEDIA_CATEGORIES.find((category) => categoryAliases[category.key].includes(normalized))?.key;
}

export function canonicalMediaCategories(values: readonly string[] | undefined, mediaType?: 'movie' | 'series'): MediaCategory[] {
  const categories = new Set<MediaCategory>();
  for (const value of values ?? []) {
    const category = canonicalMediaCategory(value);
    if (category && !(mediaType && (category === 'movies' || category === 'series'))) categories.add(category);
  }
  if (mediaType) categories.add(mediaType === 'movie' ? 'movies' : 'series');
  return MEDIA_CATEGORIES.filter((category) => categories.has(category.key)).map((category) => category.key);
}

export function mediaCategoryLabel(value: string): string {
  const category = canonicalMediaCategory(value);
  return MEDIA_CATEGORIES.find((item) => item.key === category)?.label ?? '';
}
