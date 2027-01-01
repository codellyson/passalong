<!-- Accounts as a table, on the overview and on Accounts. On a phone a row is the person and their plan. -->
<script setup lang="ts">
import type { Account } from "~/types/superadmin";

defineProps<{ accounts: Account[]; label: string }>();
</script>

<template>
  <table class="w-full table-fixed border-collapse" :aria-label="label">
    <thead>
      <tr>
        <th :class="TABLE_HEAD">Who</th>
        <th :class="TABLE_HEAD" class="w-24">Plan</th>
        <th :class="TABLE_HEAD" class="w-16 max-md:hidden">Work</th>
        <th :class="TABLE_HEAD" class="w-28 max-md:hidden">Joined</th>
        <th :class="TABLE_HEAD" class="w-28 max-md:hidden">Last seen</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="a in accounts" :key="a.id" class="group relative">
        <td :class="TABLE_CELL">
          <NuxtLink :to="`/accounts/${a.id}`" class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] font-medium text-fg no-underline group-hover:underline after:absolute after:inset-0">{{ accountName(a) }}</NuxtLink>
          <span v-if="a.name && a.email" class="block truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere] text-muted">{{ a.email }}</span>
        </td>
        <td :class="TABLE_CELL">
          <span v-if="a.status === 'suspended'" class="text-danger">Suspended</span>
          <span v-else :class="a.fields.plan === 'free' ? 'text-muted' : 'text-fg'">{{ planName(a.fields.plan) }}</span>
        </td>
        <td :class="TABLE_CELL" class="tabular-nums text-muted max-md:hidden">{{ a.fields.guides }}</td>
        <td :class="TABLE_CELL" class="tabular-nums text-muted max-md:hidden">{{ rel(a.created_at) }}</td>
        <td :class="TABLE_CELL" class="tabular-nums text-muted max-md:hidden">{{ a.last_seen_at ? rel(a.last_seen_at) : "Never" }}</td>
      </tr>
    </tbody>
  </table>
</template>
