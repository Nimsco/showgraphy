import { z } from 'zod';
import { MEDIA_CATEGORIES, canonicalMediaCategories, mediaCategoryAliases, mediaCategorySchema, type MediaCategory } from './media-categories.js';

export const COMMUNITY_CATEGORIES = MEDIA_CATEGORIES;
export type CommunityCategory = MediaCategory;

export const communityCategorySchema = mediaCategorySchema;
export const communityCategoriesSchema = z.array(communityCategorySchema)
  .max(1)
  .refine((items) => new Set(items).size === items.length, 'Categories must be unique.');

export function categoriesForCommunityPost(categories: unknown): CommunityCategory[] {
  return canonicalMediaCategories(categories);
}

export function applyCommunityCategoryFilter(filter: Record<string, unknown>, category: CommunityCategory) {
  filter.categories = { $in: mediaCategoryAliases(category) };
}
