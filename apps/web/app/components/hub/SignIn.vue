<!--
  One screen, three modes. Each states its own purpose rather than making the reader infer it from
  which of three identical tabs happens to be pressed.

  An invite needs no door here: it arrives as a link, and opening it makes the account and joins
  the team (AGENTS.md).
-->
<script setup lang="ts">
import { useMutation } from "@tanstack/vue-query";
import { SIGN_UP } from "#shared/page-views";

defineProps<{ error: string | null; expired?: boolean }>();
const emit = defineEmits<{ signedIn: [] }>();

type Mode = "login" | "signup" | "forgot";

// `?forgot=1` is where an expired reset link sends someone: straight to asking for a new one.
const route = useRoute();
const mode = ref<Mode>(route.query.forgot ? "forgot" : "login");
// `passalong login` opens /device. Signing in there is a step on the way to approving the
// terminal, so it says that rather than looking like an ordinary (or expired) hub sign-in.
const device = route.path === "/device";
const authError = ref<string | null>(null);
const notice = ref<string | null>(null);

const COPY: Record<Mode, { title: string; lede: string; submit: string; busy: string }> = {
  login: {
    busy: "Signing in…",
    title: "Sign in to Passalong",
    lede: "Pick up work sent to you, and see where the work you sent got to.",
    submit: "Sign in",
  },
  signup: {
    busy: "Creating your account…",
    title: "Create your account",
    lede: "Somewhere to keep the work you send, and to receive what is sent to you.",
    submit: "Create account",
  },
  forgot: {
    busy: "Sending…",
    title: "Reset your password",
    lede: "We'll email you a link. It works once, for an hour.",
    submit: "Email me a link",
  },
};

const copyFor = computed(() => COPY[mode.value]);

const seen = useSeen();
function go(next: Mode) {
  mode.value = next;
  // The same address, and the step a new person drops out at, so it is counted as a page.
  if (next === "signup") seen(SIGN_UP);
  authError.value = null;
  notice.value = null;
}

const PATHS: Record<Mode, string> = {
  login: "/v1/auth/login",
  signup: "/v1/auth/signup",
  forgot: "/v1/auth/forgot",
};

// Turnstile (composables/useTurnstile.ts): off until the site key is configured. The action is
// the form's mode, so a token solved for signing in opens nothing else.
const check = ref<HTMLElement | null>(null);
const turnstile = useTurnstile(check, mode);

/**
 * What a person is told when there is no token to send. Without it the API's own refusal ("we
 * couldn't confirm this came from a person") was all anyone saw, whether the box was waiting for a
 * click or a blocker had stopped the check from loading at all (2026-11-20).
 */
const CHECK_FAILED =
  "Cloudflare's check didn't finish. If you use an ad blocker or a privacy setting, allow challenges.cloudflare.com and reload; in an app's built-in browser, open this page in your browser instead.";

/**
 * Signed in, and the hub is loading behind this form. The form goes when it is drawn; until then
 * the button keeps saying what is happening. It went back to "Create account" for most of a second
 * once the server answered, which looked like nothing had happened (2026-11-07).
 */
const arriving = ref(false);

/** Pending while the request is out, so the button can say what it is doing and not be pressed twice. */
const { mutate: send, isPending: requesting } = useMutation({
  mutationFn: async (o: {
    mode: Mode;
    body: { email: string; password?: string; name?: string };
  }) => {
    const body: Record<string, string> = { ...o.body };
    if (turnstile.enabled) {
      body[TURNSTILE_FIELD] = await turnstile.token();
      if (!body[TURNSTILE_FIELD]) throw new Error(CHECK_FAILED);
    }
    const res = await fetch(PATHS[o.mode], {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const failed = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(failed.message || "That didn't work. Try again in a moment.");
    }
    return o.mode;
  },
  onSuccess: (sent) => {
    // Whether that address has an account is not something an unauthenticated caller gets to
    // learn, so the same sentence comes back either way.
    if (sent === "forgot") {
      notice.value = "If that address has an account, a reset link is on its way.";
    } else {
      arriving.value = true;
      // Never stuck: should the hub not come up, the form is usable again in a few seconds.
      setTimeout(() => (arriving.value = false), 10_000);
      emit("signedIn");
    }
  },
  onError: (err) => {
    arriving.value = false;
    authError.value = err.message;
  },
  // Siteverify spends a token on its first check, refused or not.
  onSettled: () => turnstile.reset(),
});

const sending = computed(() => requesting.value || arriving.value);

function submit(e: Event) {
  if (sending.value) return;
  authError.value = null;
  notice.value = null;
  const f = e.target as HTMLFormElement;
  const body: { email: string; password?: string; name?: string } = { email: field(f, "email") };
  if (mode.value !== "forgot") body.password = field(f, "password");
  if (mode.value === "signup") body.name = field(f, "name");
  send({ mode: mode.value, body });
}

/**
 * The scratch account, for working on this screen and the hub behind it without making one.
 *
 * Shown only when the page is being served from localhost, and the route behind it refuses unless
 * `DEMO_LOGIN=1` is set as well — so this is a convenience on top of the gate, not the gate. It is
 * computed after mount because the server rendering this page has no window to ask, and a button
 * that flickers in on a real host would be worse than one that appears a moment late on a fake one.
 */
const local = ref(false);
onMounted(() => {
  const h = window.location.hostname;
  local.value = h === "localhost" || h === "127.0.0.1" || h === "[::1]";
});

const { mutate: demo, isPending: startingDemo } = useMutation({
  mutationFn: async () => {
    const res = await fetch("/v1/auth/demo", { method: "POST" });
    // 404 is the route saying it is not turned on, which is a different thing to say than "that
    // didn't work": the fix is a line in .dev.vars, and guessing at it wastes the next ten minutes.
    if (res.status === 404)
      throw new Error("Demo sign-in is off. Put DEMO_LOGIN=1 in apps/web/.dev.vars and restart.");
    if (!res.ok) throw new Error("Could not start a demo account.");
  },
  onSuccess: () => emit("signedIn"),
  onError: (err: Error) => {
    authError.value = err.message;
  },
});
</script>

<template>
  <section class="auth">
    <AppBrand />
    <h1 v-if="device && mode === 'login'">Sign in to approve your terminal</h1>
    <h1 v-else>{{ expired ? "Signed out" : copyFor.title }}</h1>
    <p v-if="device && mode === 'login'" class="lede">
      A terminal ran <code>passalong login</code>. Sign in, and you can approve it on the next step.
    </p>
    <p v-else class="lede">{{ expired ? "Your session ended. Sign in and you are back where you were." : copyFor.lede }}</p>

    <!-- Arriving signed out and being signed out mid-session look identical otherwise, and the
         second one reads as the app having forgotten you for no reason. -->
    <p
      v-if="expired && !device"
      class="mx-auto mb-5 max-w-sm rounded-2 border border-warn bg-warn-soft px-3 py-3 font-ui text-sm text-muted"
    >
      Nothing was lost: your work lives on the server, not in this tab.
    </p>

    <div class="authcard">
      <form class="join" @submit.prevent="submit">
        <!-- Asked first, on sign-up only: without it a new person went by a random id on everything
             they and their agent did until setup asked (2026-11-07). -->
        <label v-if="mode === 'signup'">
          Your name
          <input
            name="name"
            type="text"
            required
            maxlength="80"
            placeholder="Mark Taylor"
            autocomplete="name"
          />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            required
            placeholder="mark@example.com"
            autocomplete="email"
          />
        </label>
        <label v-if="mode !== 'forgot'">
          Password
          <input
            name="password"
            type="password"
            required
            :placeholder="mode === 'signup' ? 'choose a password' : 'your password'"
            :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
          />
        </label>
        <!-- Empty, and takes no room, unless Cloudflare wants a click from this visitor. -->
        <div v-if="turnstile.enabled" ref="check" />
        <p v-if="turnstile.needsClick.value" class="m-0 font-ui text-sm text-muted">
          Tick the box above to show you're a person, then {{ copyFor.submit.toLowerCase() }}.
        </p>
        <button class="btn primary" type="submit" :disabled="sending" :aria-busy="sending">
          {{ sending ? copyFor.busy : copyFor.submit }}
        </button>

        <!-- The same treatments the hub uses: a refusal is a danger block, a "we sent it" is not
             a refusal and should not be red. Both were one unstyled line. -->
        <p
          v-if="authError"
          class="m-0 rounded-2 border border-danger bg-danger-soft px-3 py-3 font-ui text-sm text-danger"
        >
          {{ authError }}
        </p>
        <p
          v-if="notice"
          class="m-0 rounded-2 border border-ok bg-ok-soft px-3 py-3 font-ui text-sm text-ok"
        >
          {{ notice }}
        </p>
      </form>
      <p class="auth-alt">
        <template v-if="mode === 'login'">
          New here?
          <button class="linkish" type="button" @click="go('signup')">Create an account</button>
          ·
          <button class="linkish" type="button" @click="go('forgot')">Forgot password</button>
        </template>
        <template v-else-if="mode === 'signup'">
          Already have an account?
          <button class="linkish" type="button" @click="go('login')">Sign in</button>
        </template>
        <template v-else>
          Remembered it?
          <button class="linkish" type="button" @click="go('login')">Sign in</button>
        </template>
      </p>
    </div>

    <!-- Local only, and it says what it is: a throwaway account, not a tour of a filled-in one. -->
    <p v-if="local" class="auth-alt">
      <button class="linkish" type="button" :disabled="startingDemo" @click="demo()">
        {{ startingDemo ? "Making one…" : "Skip: use a scratch account" }}
      </button>
      <span class="muted"> (empty, local, and a new one each time)</span>
    </p>

    <!-- Not the form's error: this is a failed load, which on this screen means a token that was
         refused. -->
    <p
      v-if="error"
      class="mx-auto mt-4 max-w-sm rounded-2 border border-danger bg-danger-soft px-3 py-3 font-ui text-sm text-danger"
    >
      {{ error }}
    </p>
  </section>
</template>
