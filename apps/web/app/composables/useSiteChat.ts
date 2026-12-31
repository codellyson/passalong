import { APEX } from "#api/hosts";

/**
 * Passalong's own website chat, on its own public pages: the tag Channels gives any business. Only on
 * the live site, since the chat is kept there and the page's policy runs scripts from its own host.
 * Not for a `noScripts` page: a script here would loosen that page's policy (server/plugins/csp.ts).
 *
 * Only the server writes the tag. It is stamped with a nonce on the way out, so in the browser Nuxt
 * did not know it for its own and added another, and the page had two chats (2026-12-31).
 */
export function useSiteChat() {
  if (import.meta.client) return;
  if (useRequestURL().origin !== APEX) return;
  useHead({
    script: [
      {
        src: `${APEX}/chat.js`,
        "data-id": "bxewm3qbr3rbf6zn",
        async: true,
        tagPosition: "bodyClose",
      },
    ],
  });
}
