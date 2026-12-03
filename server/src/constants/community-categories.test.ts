import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { CommunityPost } from '../models/CommunityPost.js';
import { applyCommunityCategoryFilter, categoriesForCommunityPost, COMMUNITY_CATEGORIES, communityCategoriesSchema } from './community-categories.js';

describe('community categories', () => {
  it('keeps categories predefined and allows at most one selected category', () => {
    expect(COMMUNITY_CATEGORIES).toEqual(['movies', 'series', 'anime', 'k-dramas', 'c-dramas', 'j-dramas']);
    expect(communityCategoriesSchema.safeParse(['anime']).success).toBe(true);
    expect(communityCategoriesSchema.safeParse(['anime', 'series']).success).toBe(false);
    expect(communityCategoriesSchema.safeParse(['anime', 'anime']).success).toBe(false);
    expect(communityCategoriesSchema.safeParse([]).success).toBe(true);
    expect(communityCategoriesSchema.safeParse(['general']).success).toBe(false);
    expect(communityCategoriesSchema.safeParse(['unlisted']).success).toBe(false);
  });

  it('defaults new and legacy posts to no category', async () => {
    const post = new CommunityPost({ author: new mongoose.Types.ObjectId(), title: 'A discussion' });
    expect(post.categories).toEqual([]);
    await expect(post.validate()).resolves.toBeUndefined();
    expect(categoriesForCommunityPost(undefined)).toEqual([]);
    expect(categoriesForCommunityPost([])).toEqual([]);
  });

  it('adds indexed category filters without dropping existing query conditions', () => {
    const animeFilter: Record<string, unknown> = { deletedAt: null };
    applyCommunityCategoryFilter(animeFilter, 'anime');
    expect(animeFilter.categories).toEqual({ $in: ['anime', 'animation'] });

    const seriesFilter: Record<string, unknown> = { $or: [{ title: /show/i }, { content: /show/i }] };
    applyCommunityCategoryFilter(seriesFilter, 'series');
    expect(seriesFilter.categories).toEqual({ $in: ['series', 'tv-shows', 'tv-series', 'western-series'] });
    expect(seriesFilter.$or).toEqual([{ title: /show/i }, { content: /show/i }]);
  });

  it('indexes categories with creation time for filtered feeds', () => {
    expect(CommunityPost.schema.indexes().some(([keys]) => keys.categories === 1 && keys.createdAt === -1)).toBe(true);
  });
});
