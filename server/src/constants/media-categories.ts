import { z } from 'zod';

export const MEDIA_CATEGORIES = ['movies', 'series', 'anime', 'k-dramas', 'c-dramas', 'j-dramas'] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const mediaCategorySchema = z.enum(MEDIA_CATEGORIES);

const categoryAliases: Record<MediaCategory, string[]> = {
  movies: ['movies'],
  series: ['series', 'tv-shows', 'tv-series', 'western-series'],
  anime: ['anime', 'animation'],
  'k-dramas': ['k-dramas', 'k-drama'],
  'c-dramas': ['c-dramas', 'c-drama'],
  'j-dramas': ['j-dramas', 'j-drama'],
};

export function canonicalMediaCategory(value: unknown): MediaCategory | undefined {
  if (typeof value !== 'string') return undefined;
  return MEDIA_CATEGORIES.find((category) => categoryAliases[category].includes(value.toLowerCase()));
}

export function canonicalMediaCategories(values: unknown, mediaType?: 'movie' | 'series'): MediaCategory[] {
  const categories = new Set<MediaCategory>();
  if (Array.isArray(values)) {
    for (const value of values) {
      const category = canonicalMediaCategory(value);
      if (category && !(mediaType && (category === 'movies' || category === 'series'))) categories.add(category);
    }
  }
  if (mediaType) categories.add(mediaType === 'movie' ? 'movies' : 'series');
  return MEDIA_CATEGORIES.filter((category) => categories.has(category));
}

export function mediaCategoryAliases(category: MediaCategory): string[] {
  return categoryAliases[category];
}

export function mediaCategoryMongoFilter(category: MediaCategory, categoryField = 'categories', mediaTypeField = 'mediaType'): Record<string, unknown> {
  if (category === 'movies') return { [mediaTypeField]: 'movie' };
  if (category === 'series') return { [mediaTypeField]: 'series' };
  return { [categoryField]: { $in: mediaCategoryAliases(category) } };
}

export function mediaCategoryQueryValues(category: MediaCategory): string[] {
  return mediaCategoryAliases(category);
}
