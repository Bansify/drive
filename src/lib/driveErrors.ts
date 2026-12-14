export class DriveGroupMissingError extends Error {
  readonly code: string;
  readonly chatId?: string;

  constructor(code = "CHANNEL_INVALID", chatId?: string | number, cause?: unknown) {
    super(`Telegram Drive group is unavailable (${code})`);
    this.name = "DriveGroupMissingError";
    this.code = code;
    if (chatId !== undefined) {
      this.chatId = String(chatId);
    }
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

export class TopicMissingError extends Error {
  readonly code: string;
  readonly topicId?: number;

  constructor(code = "TOPIC_DELETED", topicId?: number, cause?: unknown) {
    super(`Telegram folder topic is unavailable (${code})`);
    this.name = "TopicMissingError";
    this.code = code;
    this.topicId = topicId;
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

const MISSING_GROUP_RPC_CODES = [
  "CHANNEL_INVALID",
  "CHANNEL_PRIVATE",
  "CHANNEL_PUBLIC_GROUP_NA",
  "CHANNEL_NOT_FOUND",
  "CHAT_INVALID",
  "CHAT_ID_INVALID",
  "CHAT_FORBIDDEN",
  "CHAT_WRITE_FORBIDDEN",
  "CHAT_NOT_FOUND",
  "PEER_ID_INVALID",
  "USER_BANNED_IN_CHANNEL",
  "USER_NOT_PARTICIPANT",
  "CHAT_RESTRICTED",
  "CHAT_NOT_ACCESSIBLE",
] as const;

const MISSING_TOPIC_RPC_CODES = [
  "TOPIC_DELETED",
  "TOPIC_ID_INVALID",
  "REPLY_MESSAGE_ID_INVALID",
  "TOPIC_NOT_FOUND",
] as const;

const TRANSIENT_NETWORK_TOKENS = [
  "TIMEOUT",
  "TIMED_OUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "NETWORK",
  "FETCH_FAILED",
  "FAILED TO FETCH",
  "DISCONNECTED",
  "CONNECTION CLOSED",
  "FLOOD_WAIT_",
] as const;

export function extractTelegramErrorText(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (typeof err === "object") {
    const obj = err as Record<string, unknown>;
    const parts = [obj.code, obj.errorMessage, obj.text, obj.message, obj.name]
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (parts.length > 0) return parts.join(" | ");
  }
  if (err instanceof Error) return err.message || err.name;
  return String(err);
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof Error && (err.name === "AbortError" || err.message === "Upload cancelled")) {
    return true;
  }
  return false;
}

export function isDriveGroupMissingError(err: unknown): boolean {
  if (err instanceof DriveGroupMissingError) return true;
  const text = extractTelegramErrorText(err);
  if (!text) return false;
  const upper = text.toUpperCase();

  if (MISSING_GROUP_RPC_CODES.some((code) => upper.includes(code))) {
    return true;
  }

  // Deliberately NOT treated as a missing group:
  //   MTPEERNOTFOUNDERROR, "could not resolve peer", "could not find peer"
  // Those mean the client has no cached access_hash for the peer, which happens
  // on a freshly created helper client. Classifying them as "the group is gone"
  // made a >500 MB upload blacklist the user's real Drive group and create an
  // empty replacement. Only real server answers count.
  return (
    upper.includes("CHANNEL NOT FOUND") ||
    upper.includes("CHAT NOT FOUND")
  );
}

export function isTopicMissingError(err: unknown): boolean {
  if (err instanceof TopicMissingError) return true;
  const upper = extractTelegramErrorText(err).toUpperCase();
  if (!upper) return false;
  return MISSING_TOPIC_RPC_CODES.some((code) => upper.includes(code));
}

export function isTransientNetworkError(err: unknown): boolean {
  const upper = extractTelegramErrorText(err).toUpperCase();
  if (!upper) return false;
  return TRANSIENT_NETWORK_TOKENS.some((token) => upper.includes(token));
}
