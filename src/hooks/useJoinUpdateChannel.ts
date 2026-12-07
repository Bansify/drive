import { useCallback, useEffect, useState } from "react";
import type { TelegramClient } from "@mtcute/web";

type UserProfileLike = { id?: number | string | null; firstName?: string; username?: string } | null | undefined;
type ToastFn = (message: string, type?: "success" | "error" | "info") => void;

const JOIN_CHANNEL = "bansifytech";
const JOIN_CHANNEL_URL = "https://t.me/bansifytech";

/**
 * Drives the one-time "Join the Bansify Update Channel" prompt shown after a
 * successful Telegram connection. The prompt is shown once per user (tracked
 * in localStorage) and never shown again after a join attempt or a skip.
 */
export function useJoinUpdateChannel(
  client: TelegramClient | null,
  connected: boolean,
  userProfile: UserProfileLike,
  triggerToast: ToastFn,
) {
  const [showJoinPrompt, setShowJoinPrompt] = useState(false);
  const [joiningChannel, setJoiningChannel] = useState(false);

  useEffect(() => {
    if (!connected || !userProfile?.id) return;
    if (localStorage.getItem(`tgcd_prompted_join_${userProfile.id}`) === "true") return;
    const timer = window.setTimeout(() => setShowJoinPrompt(true), 1200);
    return () => window.clearTimeout(timer);
  }, [connected, userProfile]);

  const handleJoinUpdateChannel = useCallback(async () => {
    if (!client || !userProfile?.id) return;
    setJoiningChannel(true);
    try {
      await client.joinChat(JOIN_CHANNEL);
      triggerToast("Successfully joined Bansify Update Channel!", "success");
    } catch {
      window.open(JOIN_CHANNEL_URL, "_blank");
    } finally {
      localStorage.setItem(`tgcd_prompted_join_${userProfile.id}`, "true");
      setJoiningChannel(false);
      setShowJoinPrompt(false);
    }
  }, [client, userProfile, triggerToast]);

  const handleSkipJoinChannel = useCallback(() => {
    if (userProfile?.id) localStorage.setItem(`tgcd_prompted_join_${userProfile.id}`, "true");
    setShowJoinPrompt(false);
  }, [userProfile]);

  return { showJoinPrompt, joiningChannel, handleJoinUpdateChannel, handleSkipJoinChannel };
}
