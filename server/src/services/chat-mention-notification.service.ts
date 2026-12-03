import { Notification } from '../models/index.js';
import { emitSocialNotification } from '../realtime/social-events.js';
import type { ChatMessagePayload } from '../realtime/chat.types.js';

export async function notifyGlobalChatMentions(message: ChatMessagePayload) {
  await Promise.all((message.mentions ?? []).map(async (mention) => {
    try {
      const result = await Notification.updateOne(
        { recipient: mention.id, actor: message.authorId, type: 'chat_mention', resourceId: message.id },
        { $setOnInsert: { recipient: mention.id, actor: message.authorId, type: 'chat_mention', resourceId: message.id } },
        { upsert: true },
      );
      if (result.upsertedCount) emitSocialNotification(mention.id, { type: 'chat_mention', resourceId: message.id });
    } catch (error) {
      console.warn('[Global chat mention notification failed]', { reason: error instanceof Error ? error.name : 'unknown' });
    }
  }));
}
