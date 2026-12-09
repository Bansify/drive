import { Long } from "@mtcute/core";
import type { DriveConfig } from "../types";

export function getBareChannelId(idInput: string | number): number {
  const idStr = String(idInput);
  return Number(idStr.replace(/^-100/, "").replace(/^-/, ""));
}

export function getMarkedChannelId(idInput: string | number): string {
  const bare = getBareChannelId(idInput);
  return `-100${bare}`;
}

export function accessHashString(value: unknown): string {
  return value == null ? "0" : String(value);
}

export function getPeerInput(config: DriveConfig) {
  return {
    _: "inputPeerChannel" as const,
    channelId: getBareChannelId(config.chatId),
    accessHash: Long.fromString(config.accessHash || "0"),
  };
}

export function getChannelInput(config: DriveConfig) {
  return {
    _: "inputChannel" as const,
    channelId: getBareChannelId(config.chatId),
    accessHash: Long.fromString(config.accessHash || "0"),
  };
}
