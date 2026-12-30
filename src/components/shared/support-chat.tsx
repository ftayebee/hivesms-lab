"use client";

import { useEffect } from "react";
import Script from "next/script";

/**
 * WisperBot live chat (our support inbox). Shown on the marketing site and in the customer
 * dashboard, never on a reseller's white-label domain or in the staff admin. Its domains are
 * allowed in the Content-Security-Policy (next.config.ts).
 */
export const SUPPORT_CHAT_SRC = "https://wisperbot.com/widgets/chat/6zdjw07xPkNRYdFH2SYlZqic8db9Bmaw.js";

type ChatUser = { id: string; name: string; email: string };

declare global {
  interface Window {
    WisperBotSettings?: { user_id: string; name: string; email: string };
    WisperBot?: (command: "identify" | "logout", data?: { user_id: string; name: string; email: string }) => void;
  }
}

function settingsFor(user: ChatUser) {
  return { user_id: user.id, name: user.name, email: user.email };
}

/**
 * Signed-in customer: their chat history follows them across devices. The settings are set when
 * the widget script loads (lazyOnload: after the page is idle) and again if the user changes.
 */
export function SupportChat({ user }: { user?: ChatUser }) {
  const id = user?.id;
  const name = user?.name ?? "";
  const email = user?.email ?? "";

  useEffect(() => {
    if (!id) return;
    const data = settingsFor({ id, name, email });
    window.WisperBotSettings = data;
    window.WisperBot?.("identify", data); // widget already running (e.g. opened on the marketing site)
  }, [id, name, email]);

  return (
    <Script
      id="wisperbot-chat"
      src={SUPPORT_CHAT_SRC}
      strategy="lazyOnload"
      onReady={() => {
        if (id) window.WisperBotSettings = settingsFor({ id, name, email });
      }}
    />
  );
}

/** Call before signing out so the next visitor on this browser does not see the chat history. */
export function supportChatLogout() {
  try {
    window.WisperBot?.("logout");
  } catch {
    /* widget not loaded */
  }
  delete window.WisperBotSettings;
}
