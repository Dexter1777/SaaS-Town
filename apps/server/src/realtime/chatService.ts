import { randomUUID } from 'node:crypto';
import {
  CHAT_BUBBLE_MAX_LENGTH,
  CHAT_MAX_LENGTH,
  CHAT_RATE_LIMIT_MS,
  CHAT_SERVER_BUFFER_MAX,
  type ChatErrorCode,
  type ChatMessagePayload,
  truncateBubbleText,
} from '@saas-town/shared';
import type { PlayerRecord } from './playerRegistry.js';

export interface BufferedChatMessage {
  id: string;
  senderKey: string;
  senderName: string;
  roomId: string;
  text: string;
  timestamp: string;
}

export type ChatSubmitResult =
  | {
      ok: true;
      message: ChatMessagePayload;
    }
  | {
      ok: false;
      code: ChatErrorCode;
      error: string;
      retryAfterMs?: number;
    };

export class ChatService {
  private readonly lastSentByActor = new Map<string, number>();
  private readonly buffer: BufferedChatMessage[] = [];
  private readonly bufferById = new Map<string, BufferedChatMessage>();

  getMessageById(id: string): BufferedChatMessage | undefined {
    return this.bufferById.get(id);
  }

  private recordMessage(message: ChatMessagePayload): void {
    const entry: BufferedChatMessage = {
      id: message.id,
      senderKey: message.senderKey,
      senderName: message.senderName,
      roomId: message.roomId,
      text: message.text,
      timestamp: message.timestamp,
    };
    this.buffer.push(entry);
    this.bufferById.set(entry.id, entry);
    while (this.buffer.length > CHAT_SERVER_BUFFER_MAX) {
      const evicted = this.buffer.shift();
      if (evicted) {
        this.bufferById.delete(evicted.id);
      }
    }
  }

  submit(sender: PlayerRecord, rawText: unknown, nowMs: number = Date.now()): ChatSubmitResult {
    if (typeof rawText !== 'string') {
      return {
        ok: false,
        code: 'invalid_message',
        error: 'Mensagem invalida.',
      };
    }

    const text = rawText.replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
    if (text.length === 0) {
      return {
        ok: false,
        code: 'invalid_message',
        error: 'Digite uma mensagem antes de enviar.',
      };
    }

    if (text.length > CHAT_MAX_LENGTH) {
      return {
        ok: false,
        code: 'invalid_message',
        error: `A mensagem pode ter no maximo ${CHAT_MAX_LENGTH} caracteres.`,
      };
    }

    const lastSentAt = this.lastSentByActor.get(sender.actorKey);
    if (lastSentAt !== undefined) {
      const elapsed = nowMs - lastSentAt;
      if (elapsed < CHAT_RATE_LIMIT_MS) {
        return {
          ok: false,
          code: 'rate_limited',
          error: 'Aguarde um segundo antes de enviar outra mensagem.',
          retryAfterMs: CHAT_RATE_LIMIT_MS - elapsed,
        };
      }
    }

    this.lastSentByActor.set(sender.actorKey, nowMs);

    const message: ChatMessagePayload = {
      id: randomUUID(),
      senderKey: sender.actorKey,
      senderName: sender.displayName,
      senderSkin: sender.skin,
      roomId: sender.roomId,
      text,
      bubbleText: truncateBubbleText(text, CHAT_BUBBLE_MAX_LENGTH),
      timestamp: new Date(nowMs).toISOString(),
    };
    this.recordMessage(message);

    return {
      ok: true,
      message,
    };
  }
}
