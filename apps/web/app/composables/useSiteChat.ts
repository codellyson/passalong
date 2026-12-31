import { APEX } from "#api/hosts";

/**
 * Passalong's own website chat, on its own public pages: the tag Channels gives any business. Only on
 * the live site, since the chat is kept there and the page's policy runs scripts from its own host.
 * Not for a `noScripts` page: a script here would loosen that page's policy (server/plugins/csp.ts).
 */
export function useSiteChat() {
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
