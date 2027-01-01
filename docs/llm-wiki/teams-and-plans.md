# Teams and plans

**An account is not the product; a team is.** The hub of an account with no team is empty until
someone hands it something, which is why setup and the empty Needs you offer an invite paste. An
invite is a link, and opening it makes the account and joins the team.

## Addressing

Inside a team, `to:` is one of three, and the inbox ranks them in this order:

1. `@handle` — one person. Someone chose you.
2. `#group` — the people who do a thing (`team_group`, `group_member`). Every member sees it as
   addressed to them (`for_me`). One member taking it, an agent holding it, or a hand-in clears it
   from the others — never from someone named by handle. That
   rule is `ANSWERED_ELSEWHERE` in claims.ts, read by the inbox and sent on every row as
   `answered_elsewhere`, so the board and the lists agree. Everyone in the team sees it on the
   board; only the group is told it is for them.
3. absent — the whole team. Chose nobody.

Every surface that shows the lane says why each piece of work is there (named, group, team), because
the order is only honest if its reason is visible. Groups are addresses, not permissions.

## Plans

What an account may sync is a **name**, not a number: `unlimited` (a seat on a paid team, or Solo),
`free` (a ceiling — the only case where the number means anything), `none` (nothing syncs). It was
one integer where 0 meant unlimited, and the day "may sync nothing" arrived, both zeroes read as
unlimited.

- **Premium** (stored as `team`) is $20 a month for up to 10 seats and lifts whoever sits in it; bigger teams are set up by hand. Seats are counted where somebody joins, not at
  checkout. A plan belongs to the team; an account's ceiling is derived from it on every read, never
  copied onto the account.
- **Solo** is one person's plan (`account.plan`). It is no longer sold (2026-12-22): there is no checkout for it. Whoever has one keeps it, can cancel it from Settings, and an operator can still give it.
- **Yearly** is a second Bachs product ($200: two months free), chosen at checkout with `{ yearly: true }`. It grants the same plan, so the webhook does not care which was bought. Offered only once `BACHS_TEAM_YEARLY_PRODUCT` is set.
- **Free** is one piece of work to try Passalong (2026-11-20, the author's call: if you want to try it, pay). `FREE_SYNC_LIMIT` is `"1"`, counted as work ever made outside a paying team (`account.work_made`, migration 0089, raised in `PUT /v1/work/:id`), because deleted work leaves no row and counting what is kept let anyone delete and remake for ever. `FREE_SIGNUP` stays `"1"`, so every account without a plan, grandfathered or not, gets the same one. Since 2026-12-17 every password sign-up starts in a **Starter** team (plan `free`, named "Ola's team" from the first name, renamed in setup; `makeTeam()` in index.ts), since nobody runs agentic project management alone. The account and its team are written together, both or neither (2027-01-01): before, a team that failed left an account whose email was then refused as taken. Such an account can still sign in, and setup makes its team. A team's slug is its name's, then with a number up to `-49`, then with six random letters, so a common name never runs out, and a slug somebody else takes first is chosen again (`newTeam()` in new-team.ts). A Starter team takes members up to `STARTER_SEATS` (2: you and one other, since 2026-12-23; 4 before, and a team already over keeps its people), a Premium plan up to its seats, a lapsed team none: refused where an invite is made and where it is accepted (`takesMembers()`, `seatsFull()` in quota.ts). An invite's account is made elsewhere and joins its team instead. Accounts that were teamless before stay so. A Starter team's work is the team's: `STARTER_WORK` (100) pieces ever made in it, counted on `team.work_made` (migration 0104), with the warning at 80 and the wall at 100 told to whoever reached it and the team's owners. Work outside any team, or in a team that is not Starter or paying, still counts on the account against the one-piece try. `/v1/me` says `starter: true` when the count it gives is a Starter team's. `PATCH /v1/teams/:slug` renames a team, owner only, name only.
- **Lapsed is read-only, not dark.** New work stops flowing in; nothing already there is withheld,
  and work already in flight keeps closing — taking, handing in and passing belong to whoever does the
work, not the person who missed a payment.
- **Checkout is hosted** by Bachs, a merchant of record, and its billing page is where a payer changes
  a card or cancels; the webhook, verified over the raw body, is what writes a plan, and an event
  older than the stored plan is dropped. An event from another subscription never ends the stored one
  or replaces one still paying; a second paying subscription alerts admins (`billed_twice`) to refund.
  A cancelled plan stays paid to the end of its period, and the hub says when it ends (`plan_ends`). Test or live is read off the key itself.
  In Settings a plan is shown as facts in labelled rows — Plan (with a "Test mode" label when the
  key is a sandbox one), Seats or Work used, Ends on, Billing with the one primary action — and a
  team's checkout is drawn for its owner only; everyone else reads who can change it (2026-10-30). A member of a team somebody else pays for
  sees their own plan first, then the team's named as the team's, without its price or when it ends
  (2027-01-01): "Premium" alone on that page read as the member's own.
- **Gifts** end on their date, and never touch a subscription. The admin hub's "Give plan" gives one through the same `gift()`, so the same rules hold there. Deleting an account from the hub is refused while they own a team with anyone else in it, or still pay for Solo.
- **Paid by invoice**: a plan set by hand in superadmin (Plans given, or an account's page) can be marked as paid by invoice, then or later (`plan_invoiced`, migration 0128). It ends on its date like a gift, but it is counted and listed under Subscriptions, and the customer reads "Paid until" rather than "Given until". Premium holds 10 people unless a number is said. Once they subscribe by card, the card subscription is the plan.

## Roles

`account.role` is `''` or `super` — whoever runs Passalong, at `superadmin.passalong.dev`. Only an account the
deployment names in `ADMIN_ACCOUNTS` may make or remove a super.

## Sources
- `apps/api/src/quota.ts`, `apps/api/src/billing.ts`, `apps/api/src/gifts.ts`
- [AGENTS.md](../../AGENTS.md): "Teams (M2)", "Three addresses…", "A plan belongs to a team…", "What an account may sync is a name…", "The checkout is hosted…"
- [docs/PRD.md](../PRD.md) §11
