<!--
  Signing in to superadmin: an email and a password, and nothing else. No account is made here, and a
  forgotten password is reset on the site itself. The server makes no session for anyone who doesn't
  run Passalong, and says so once their password is right (POST /v1/auth/login).
-->
<script setup lang="ts">
import { superadminSite } from "#api/hosts";

defineProps<{ expired?: boolean }>();
const emit = defineEmits<{ signedIn: [] }>();

const site = superadminSite(useRequestURL().href);
const refused = ref("");
const busy = ref(false);
const check = ref<HTMLElement | null>(null);
const turnstile = useTurnstile(check, ref("login"));

async function submit(e: Event) {
  if (busy.value) return;
  const f = e.target as HTMLFormElement;
  const body: Record<string, string> = { email: field(f, "email"), password: field(f, "password") };
  busy.value = true;
  refused.value = "";
  try {
    if (turnstile.enabled) body[TURNSTILE_FIELD] = await turnstile.token();
    const res = await fetch("/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return emit("signedIn");
    const said = (await res.json().catch(() => ({}))) as { message?: string };
    refused.value = said.message || "That didn't work. Try again in a moment.";
  } catch {
    refused.value = "Passalong couldn't be reached. Check your connection and try again.";
  } finally {
    busy.value = false;
    turnstile.reset();
  }
}
</script>

<template>
  <section class="auth">
    <AppBrand />
    <h1>{{ expired ? "Signed out" : "Superadmin" }}</h1>
    <p class="lede">
      {{ expired ? "Your session ended. Sign in and you are back where you were." : "For the people who run Passalong. Sign in with your Passalong account." }}
    </p>
    <div class="authcard">
      <form class="join" @submit.prevent="submit">
        <label>
          Email
          <input name="email" type="email" placeholder="mark@example.com" required autocomplete="email" />
        </label>
        <label>
          Password
          <input name="password" type="password" placeholder="your password" required autocomplete="current-password" />
        </label>
        <div v-if="turnstile.enabled" ref="check" />
        <button class="btn primary" type="submit" :disabled="busy" :aria-busy="busy">
          {{ busy ? "Signing in…" : "Sign in" }}
        </button>
        <p v-if="refused" role="alert" class="m-0 rounded-2 border border-danger bg-danger-soft px-3 py-3 font-ui text-sm text-danger">
          {{ refused }}
        </p>
      </form>
      <p class="auth-alt"><a :href="`${site}/hub?forgot=1`">Forgot password</a></p>
    </div>
  </section>
</template>
