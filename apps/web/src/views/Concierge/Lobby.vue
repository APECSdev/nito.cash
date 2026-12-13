<!-- apps/web/src/views/Concierge/Lobby.vue

     DESK: Guest Services (hotel-style front desk) — CashShuffle is LIVE
     over Nostr; the Quantum Vault is LIVE in-wallet; the CashFusion door
     is a design preview.

     The Desk is now a two-door guest-services landing:
       01 Quantum Vault — the in-wallet post-quantum savings vault (the
                          scheme-100' Schnorr + SLH-DSA-128s hybrid with the
                          hidden Q-Day escape — store/modules/quantumvault.js).
       02 CashFusion  — Nostr only; the existing CashFusion pool is NOT
                        supported by this desk.

     Clicking either card swaps the Desk content in place to that service;
     "← Guest services" returns to the landing.

     The CashFusion door is a DESIGN PREVIEW: every figure is transcribed from
     published research, and NOTHING here contacts a relay, a coordinator or
     the chain. The only side effects are local (`displayNotification`).

     Sources for every claim rendered below (verified 2025-07-01 / 2026-11-22):
       - QUANTUM VAULT: the scheme-100' Universal Hybrid + Q-Day Escape
         wrapper, bitcoincashresearch.org/t/…/2745 — implemented clean-room
         in src/lib/quantum-vault/ and pinned byte-exact against the live
         mainnet spends committed under tests/fixtures/quantum-vault/
         (PROVENANCE.md). SLH-DSA-128s per FIPS 205; stateless; every
         spend pre-broadcast VM-gated on BCH_2026_05.
       - CASHFUSION: CANONICAL /research/cashfusion — topic 02 of the 5-topic
         hub ("CashFusion survey + our P2P-over-Nostr research"). The Nostr
         sections keep their anchors: #six-phases, #gate-evidence, #boundary.
         Local source of truth: /Workspace/apecsdev/hushyourmoney
           web/pages/research/cashfusion.vue (893 lines, 18 Nostr mentions)
           web/pages/research/index.vue:25 (TOPICS entry 02)
       - RETIRED STANDALONE PAGE: commit 7b7c417 deleted
         web/pages/research/nostr-fusion.vue (608 lines) and added
         `'/research/nostr-fusion': { redirect: { to: '/research/cashfusion',
          statusCode: 301 } }` (web/nuxt.config.ts:94).
         - http://127.0.0.1:3100/research/nostr-fusion -> 301 /research/cashfusion
           (local dev server runs the CURRENT tree)
         - http://hushyourmoney.com/research/nostr-fusion -> 301 (scheme
           upgrade) -> https://.../research/nostr-fusion -> HTTP 200 with the
           OLD standalone page: PRODUCTION IS STALE vs 7b7c417. Hence the
           links below point at the canonical /research/cashfusion.
         - /research/nostr-relay (the URL first supplied) -> HTTP 404.
       - apps/web/src/lib/pool/{merkle,notes,prover,seal}.js  (in-wallet pool lib)
       - apps/web/src/store/modules/wallets/actions/createWallet.js:19
         (the `(f) Fusion` ACCOUNT STATUS CODE — the only CashFusion mention
          anywhere in apps/web/src; no fusion client is wired)

     DEMO ROUND ("Request a round"): a purely local, timed simulation of a
     five-party fusion round — peers seat one at a time (the 5-participant
     design floor), the six phases light up in sequence, and the table settles
     with the measured G3 numbers (10 in / 10 out · 1,760 B · fee 5,000 sats
     · 10/10 signatures verified). No relay, coordinator or chain is ever
     contacted; every timer is cleared on unmount.

     Tailwind only (Phase D): no scoped CSS, all colours via @theme tokens so
     the light/dark switch keeps working.
-->
<template>
    <main class="flex flex-col flex-1 min-h-0 px-[20px] pb-[max(24px,env(safe-area-inset-bottom))] overflow-y-auto [-webkit-overflow-scrolling:touch]">

        <!-- ============================================================
             SERVICE — CashFusion (Nostr only). Opened from the landing.
             ============================================================ -->
        <template v-if="activeService === 'cashshuffle'">
            <CashShuffle @back="closeService" />
        </template>

        <template v-if="activeService === 'cashfusion'">

            <!-- Back to the guest-services landing. -->
            <div class="flex items-center justify-between gap-[10px] pt-[10px]">
                <Button
                    @click="closeService"
                    label="← Guest services"
                    small
                    blank />

                <span class="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted">
                    Desk &middot; Guest services
                </span>
            </div>

            <!-- The service plaque. -->
            <section class="shrink-0 mt-[12px] overflow-hidden rounded-[18px] border border-hr border-t-[3px] border-t-secondary bg-box-bg">
                <div class="flex items-start gap-[14px] p-[16px]">
                    <!-- Relay glyph (inline: no relay glyph exists in compiled-icons). -->
                    <div class="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-secondary text-secondary-fg shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
                        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
                            stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="2.2" />
                            <path d="M7.8 16.2a6 6 0 0 1 0-8.4" />
                            <path d="M16.2 7.8a6 6 0 0 1 0 8.4" />
                            <path d="M5 19a10 10 0 0 1 0-14" />
                            <path d="M19 5a10 10 0 0 1 0 14" />
                        </svg>
                    </div>

                    <div class="min-w-0">
                        <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                            Guest service &middot; 02
                        </div>

                        <div class="mt-[2px] flex items-start justify-between gap-[8px]">
                            <h1 class="text-[20px] font-bold leading-[26px]">
                                CashFusion
                            </h1>

                            <span class="shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass('gold')">
                                Nostr only
                            </span>
                        </div>

                        <p class="mt-[5px] text-[12px] leading-[17px] text-fg-muted">
                            No pool. No coordinator server. Peers self-elect; relays carry sealed mail.
                            This desk does not support the existing CashFusion pool.
                        </p>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-[10px] border-t border-hr p-[14px]">
                    <Button
                        @click="requestRound"
                        :label="requestLabel"
                        :loading="requestState === 'asking'"
                        loading-label="Asking the desk…"
                        small
                        :disabled="requestState === 'round'" />

                    <span class="text-[12px] leading-[16px] text-fg-muted">
                        Design preview &middot; no relay contacted
                    </span>
                </div>
            </section>

            <!-- The Nostr-only service record (no classic pool row). -->
            <dl class="mt-[10px] shrink-0 rounded-[14px] border border-hr bg-box-bg px-[14px] py-[10px] text-[11px] leading-[15px]">
                <template v-for="fact of cashfusionFacts" :key="fact.k">
                    <div class="flex gap-[10px] py-[3px]">
                        <dt class="w-[78px] shrink-0 text-fg-muted">{{ fact.k }}</dt>
                        <dd class="min-w-0 flex-1">{{ fact.v }}</dd>
                    </div>
                </template>
            </dl>

            <!-- ============================================================
                 THE DOSSIER — itinerary, register and house boundaries.
                 Always visible inside the CashFusion service; all values are
                 measured numbers from the published research.
                 ============================================================ -->
            <section class="shrink-0 mt-[10px] overflow-hidden rounded-[16px] border border-hr bg-box-bg">

                <!-- Tonight's itinerary: the six-phase round. -->
                <div class="p-[14px]">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        Tonight&rsquo;s itinerary
                    </div>

                    <div class="mt-[3px] text-[12px] leading-[16px] text-fg-muted">
                        One round, six phases. The coordinator is the lowest ephemeral
                        pubkey &mdash; there is no server to bribe.
                    </div>

                    <ol class="mt-[10px] flex flex-col">
                        <li
                            v-for="phase of itinerary"
                            :key="phase.n"
                            class="flex items-start gap-[10px] border-t border-hr py-[8px] first:border-t-0 first:pt-0">

                            <span class="w-[18px] shrink-0 text-[11px] font-bold tabular-nums text-fg-muted">
                                {{ phase.n }}
                            </span>

                            <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-[8px]">
                                    <span class="text-[13px] font-semibold">{{ phase.name }}</span>

                                    <span class="rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass(phase.tone)">
                                        {{ phase.state }}
                                    </span>
                                </div>

                                <p class="mt-[2px] text-[11px] leading-[15px] text-fg-muted">
                                    {{ phase.detail }}
                                </p>
                            </div>
                        </li>
                    </ol>
                </div>

                <!-- House register: the measured gates. -->
                <div class="border-t border-hr p-[14px]">
                    <div class="flex items-baseline justify-between gap-[8px]">
                        <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                            House register
                        </div>

                        <a
                            href="https://hushyourmoney.com/research/cashfusion#gate-evidence"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-link">
                            Gate evidence &rarr;
                        </a>
                    </div>

                    <div class="mt-[8px] flex flex-col gap-[6px] text-[11px] leading-[15px]">
                        <div v-for="row of register" :key="row.k" class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">{{ row.k }}</div>
                            <div class="min-w-0 flex-1 text-fg-muted">{{ row.v }}</div>
                        </div>
                    </div>
                </div>

                <!-- Do not disturb: what the round does NOT give you. -->
                <div class="border-t border-hr p-[14px]">
                    <h6 class="dark">DO NOT DISTURB</h6>

                    <ul class="flex flex-col gap-[5px] text-[11px] leading-[15px] text-fg-muted">
                        <li v-for="(item, index) of boundaries" :key="index" class="flex gap-[8px]">
                            <span>&middot;</span>
                            <span>{{ item }}</span>
                        </li>
                    </ul>
                </div>

                <!-- The canonical source (verified live: HTTP 200). -->
                <div class="border-t border-hr p-[14px] text-[11px] leading-[15px]">
                    <a
                        href="https://hushyourmoney.com/research/cashfusion#six-phases"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="font-semibold text-fg-link underline decoration-hr underline-offset-2">
                        Read topic 02 (CashFusion + P2P over Nostr) &rarr;
                    </a>
                </div>
            </section>

            <!-- ============================================================
                 THE ROUND TABLE (DESIGN PREVIEW) — appears once a round is requested.
                 Peers seat one at a time; the six phases light up in order;
                 the table settles with the measured G3 numbers. All local.

                 NOTE: `shrink-0` — same flex-shrink collapse as the plaque
                 above; the table is the tallest block on this screen.
                 ============================================================ -->
            <section v-if="requestState === 'round' || requestState === 'done'" class="shrink-0 mt-[10px] overflow-hidden rounded-[16px] border border-hr bg-box-bg">

                <div class="flex items-center justify-between gap-[10px] border-b border-hr p-[14px]">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        Table 02b &middot; {{ requestState === 'done' ? 'round settled' : 'round in session' }}
                    </div>

                    <span class="rounded-full bg-secondary px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em] text-secondary-fg">
                        Design preview
                    </span>
                </div>

                <!-- Seating: the 5-participant design floor. -->
                <div class="p-[14px]">
                    <div class="flex items-baseline justify-between gap-[8px]">
                        <div class="text-[11px] font-semibold">Seating</div>

                        <div class="text-[12px] tabular-nums text-fg-muted">
                            {{roundPeers}}/5 peers
                        </div>
                    </div>

                    <div class="mt-[6px] flex flex-wrap gap-[6px]">
                        <span
                            v-for="(peer, index) of roundPeerTags.slice(0, roundPeers)"
                            :key="peer"
                            class="inline-flex items-center gap-[4px] rounded-full border border-hr px-[8px] py-[2px] text-[12px]">
                            {{peer}}

                            <span
                                v-if="index === 0"
                                class="rounded-full bg-secondary px-[5px] text-[11px] font-bold uppercase tracking-[0.1em] text-secondary-fg">
                                coordinator
                            </span>
                        </span>

                        <span
                            v-if="roundPeers < 5"
                            class="rounded-full border border-dashed border-hr px-[8px] py-[2px] text-[12px] text-fg-muted">
                            waiting&hellip;
                        </span>
                    </div>

                    <p class="mt-[6px] text-[12px] leading-[16px] text-fg-muted">
                        The lowest ephemeral pubkey runs the desk — there is no coordinator server to bribe.
                    </p>
                </div>

                <!-- The six phases, live. -->
                <div class="border-t border-hr p-[14px]">
                    <ol>
                        <li
                            v-for="(phase, index) of itinerary"
                            :key="phase.n"
                            class="flex items-center gap-[10px] border-t border-hr py-[7px] first:border-t-0 first:pt-0">

                            <span class="w-[18px] shrink-0 text-[11px] font-bold tabular-nums text-fg-muted">
                                {{phase.n}}
                            </span>

                            <span
                                class="flex-1 text-[12px] font-semibold"
                                :class="index <= roundPhase ? 'text-fg' : 'text-fg-muted'">
                                {{phase.name}}
                            </span>

                            <span
                                class="rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]"
                                :class="toneClass(phaseTone(index))">
                                {{phaseState(index)}}
                            </span>
                        </li>
                    </ol>
                </div>

                <!-- Settled: the measured G3 run, transcribed. -->
                <div v-if="requestState === 'done'" class="border-t border-hr p-[14px]">
                    <h6 class="dark">ROUND SETTLED</h6>

                    <div class="mt-[6px] flex flex-col gap-[4px] text-[11px] leading-[15px]">
                        <div class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">Inputs</div>
                            <div class="min-w-0 flex-1 text-fg-muted">10 (2 per peer)</div>
                        </div>
                        <div class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">Outputs</div>
                            <div class="min-w-0 flex-1 text-fg-muted">10 &middot; onion-wrapped</div>
                        </div>
                        <div class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">Size</div>
                            <div class="min-w-0 flex-1 text-fg-muted">1,760 B</div>
                        </div>
                        <div class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">Fee</div>
                            <div class="min-w-0 flex-1 text-fg-muted">5,000 sats &le; estBytes &times; 5 sat/B</div>
                        </div>
                        <div class="flex gap-[10px]">
                            <div class="w-[86px] shrink-0 font-semibold">Signatures</div>
                            <div class="min-w-0 flex-1 text-fg-muted">10/10 verified</div>
                        </div>
                    </div>

                    <p class="mt-[10px] text-[12px] leading-[16px] text-fg-muted">
                        Numbers transcribed from the published G3 run. This table never touched
                        a relay, a peer or the chain &mdash; reset it below.
                    </p>

                    <div class="mt-[10px] flex gap-[10px]">
                        <Button
                            @click="resetRound"
                            label="Reset the demo"
                            small
                            secondary />
                    </div>
                </div>
            </section>
        </template>

        <!-- ============================================================
             SERVICE — the Quantum Vault (LIVE in-wallet).
             ============================================================ -->
        <QuantumVault
            v-else-if="activeService === 'quantumvault'"
            @back="closeService" />

        <!-- ============================================================
             LANDING — DESK: Guest Services.
             ============================================================ -->
        <template v-else>

            <!-- ============================================================
                 RIBBON — the desk's live status.
                 ============================================================ -->
            <div class="flex items-center justify-between gap-[10px] pt-[10px]">
                <span class="inline-flex items-center gap-[6px] rounded-full bg-secondary px-[10px] py-[3px] text-[11px] font-bold uppercase tracking-[0.18em] text-secondary-fg">
                    Live desk
                </span>

                <span class="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted">
                    Guest services &middot; open 24h
                </span>
            </div>

            <!-- ============================================================
                 BRASS PLAQUE — the desk itself.

                 NOTE: `shrink-0` is REQUIRED. `main` is a fixed-height flex
                 column; when the content overflows, flex-shrink squishes the
                 items — and an `overflow-hidden` item collapses to its
                 automatic minimum size of ZERO (measured: 2px of borders).
                 Without this the plaque (and the service cards below)
                 silently vanish mid-scroll.
                 ============================================================ -->
            <section class="shrink-0 mt-[12px] overflow-hidden rounded-[18px] border border-hr border-t-[3px] border-t-secondary bg-box-bg">
                <div class="flex items-start gap-[14px] p-[16px]">
                    <!-- Desk bell (inline: no bell glyph exists in compiled-icons). -->
                    <div class="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-secondary text-secondary-fg shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
                        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
                            stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M6 16.5h12a6 6 0 0 0-6-10.5 6 6 0 0 0-6 10.5Z" />
                            <path d="M12 6V3.8" />
                            <path d="M4.2 19.2h15.6" />
                        </svg>
                    </div>

                    <div class="min-w-0">
                        <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                            The Concierge Desk
                        </div>

                        <h1 class="mt-[2px] text-[20px] font-bold leading-[26px]">
                            Guest services.
                        </h1>

                        <p class="mt-[5px] text-[12px] leading-[17px] text-fg-muted">
                            Two quiet ways to move. CashShuffle runs live over Nostr; the other
                            doors are previews &mdash; nothing is booked, signed or broadcast.
                        </p>
                    </div>
                </div>

                <div class="flex gap-[10px] border-t border-hr p-[14px]">
                    <Button
                        @click="ring"
                        label="Ring for the concierge"
                        small />

                    <Button
                        @click="houseRules = !houseRules"
                        label="House rules"
                        small
                        blank />
                </div>
            </section>

            <!-- ============================================================
                 HOUSE RULES — the desk's ground rules, in hotel voice.
                 ============================================================ -->
            <section v-if="houseRules" class="mt-[10px] rounded-[14px] border border-dashed border-hr bg-box-bg p-[14px]">
                <ul class="flex flex-col gap-[6px] text-[12px] leading-[17px] text-fg-muted">
                    <li v-for="(rule, index) of houseRulesList" :key="index" class="flex gap-[8px]">
                        <span class="text-fg-muted">&mdash;</span>
                        <span>{{ rule }}</span>
                    </li>
                </ul>
            </section>

            <!-- ============================================================
                 GUEST SERVICES — the two doors, side by side on desktop.
                 ============================================================ -->
            <div class="mt-[18px] flex items-baseline justify-between gap-[10px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    Guest services
                </div>
                <div class="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted">
                    Two doors &middot; pick one
                </div>
            </div>

            <div class="mt-[8px] grid shrink-0 grid-cols-1 gap-[10px] md:grid-cols-2">
                <article
                    v-for="(service, index) of services"
                    :key="service.id"
                    role="button"
                    tabindex="0"
                    class="group flex cursor-pointer flex-col overflow-hidden rounded-[16px] border border-hr bg-box-bg text-left animate-rise motion-reduce:animate-none transition-[color,border-color,box-shadow] hover:border-secondary hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)] focus-visible:border-secondary"
                    :style="{ animationDelay: String(index * 60) + 'ms' }"
                    @click="openService(service.id)"
                    @keydown.enter.prevent="openService(service.id)"
                    @keydown.space.prevent="openService(service.id)">

                    <div class="flex items-start gap-[10px] p-[14px]">
                        <!-- Door number (the guest-service number). -->
                        <div class="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] border border-hr text-[13px] font-bold tabular-nums">
                            {{ service.suite }}
                        </div>

                        <div class="min-w-0 flex-1">
                            <div class="flex items-start justify-between gap-[8px]">
                                <h2 class="text-[15px] font-semibold leading-[20px]">
                                    {{ service.name }}
                                </h2>

                                <span class="shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass(service.tone)">
                                    {{ service.status }}
                                </span>
                            </div>

                            <p class="mt-[3px] text-[12px] leading-[16px] text-fg-muted">
                                {{ service.tagline }}
                            </p>
                        </div>
                    </div>

                    <!-- Front-desk card: label/value rows (a hotel key card). -->
                    <dl class="border-t border-hr px-[14px] py-[10px] text-[11px] leading-[15px]">
                        <template v-for="fact of service.facts" :key="fact.k">
                            <div class="flex gap-[10px] py-[3px]">
                                <dt class="w-[78px] shrink-0 text-fg-muted">{{ fact.k }}</dt>
                                <dd class="min-w-0 flex-1">{{ fact.v }}</dd>
                            </div>
                        </template>
                    </dl>

                    <div class="mt-auto flex items-center justify-between gap-[10px] border-t border-hr p-[12px]">
                        <span class="text-[12px] font-semibold uppercase tracking-[0.12em] text-fg-muted">
                            {{ service.action }}
                        </span>

                        <span class="text-[11px] font-semibold text-fg-link group-hover:underline">
                            Open service &rarr;
                        </span>
                    </div>
                </article>
            </div>

            <!-- ============================================================
                 BELL SERVICE — the original Lobby actions, still unearned.
                 ============================================================ -->
            <Footer>
                <Button @click="coming" label="Open Chat" double secondary :disabled="!hasPrivilege" />
                <Button @click="coming" label="Today's Deals" double secondary :disabled="!hasPrivilege" />
            </Footer>

            <Footer>
                <p class="text-[11px] leading-[15px] text-fg-muted">
                    Bell service runs on mock data. No relay was contacted, no round was
                    opened, and no coin left this device.
                </p>
            </Footer>
        </template>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions } from 'vuex'

/* Import components. */
import { Button, Footer } from '@/components'

/* Import the Quantum Vault service (LIVE in-wallet). */
import QuantumVault from './Desk/QuantumVault.vue'
/* Import the CashShuffle service (the protocol demo). */
import CashShuffle from './Desk/CashShuffle.vue'

export default {
    components: {
        Button,
        Footer,
        QuantumVault,
        CashShuffle,
    },
    data: () => {
        return {
            /* Preserved from the original Lobby: the two desk actions stay
               locked until a privilege model exists. */
            hasPrivilege: false,

            /* Which guest service is open (null = the landing). */
            activeService: null,

            /* Mock round lifecycle: null -> 'asking' -> 'round' -> 'done'.
               ('asking' shows the spinner; 'round' seats peers + runs the
               phases; 'done' shows the settled card with the G3 numbers.) */
            requestState: null,

            /* Seating count (0..5) and the phase cursor (-1 = seating,
               0..5 = running that itinerary phase, 6 = all complete). */
            roundPeers: 0,
            roundPhase: -1,

            /* Deterministic, clearly-fake ephemeral peer tags (the LOWEST
               pubkey — the first, sorted — becomes the coordinator). */
            roundPeerTags: [
                '0x1c…9f',
                '0x2d…7a',
                '0x3e…b1',
                '0x4a…03',
                '0x5f…e8',
            ],

            /* House-rules panel visibility. */
            houseRules: false,

            /* House rules (the desk's ground rules, hotel voice). */
            houseRulesList: [
                'The desk\'s figures are transcribed from published research. CashShuffle contacts Nostr relays only when you opt in; the Quantum Vault talks to the chain only when you sign an action.',
                'The CashFusion door moves nothing (design preview). The Quantum Vault signs and broadcasts ONLY when you press its action buttons — and every spend is VM-verified before it leaves.',
                'The front desk never asks for a seed phrase, and neither do we — the vault keys derive from your wallet\'s own seed, in RAM only.',
            ],

            /* The two guest services (the doors on the landing). */
            services: [
                {
                    id: 'quantumvault',
                    suite: '01',
                    name: 'Quantum Vault',
                    tagline: 'Post-quantum savings for Bitcoin Cash. Two locks — Schnorr AND a stateless SLH-DSA-128s key — with a hidden Q-Day escape.',
                    status: 'Live · in-wallet',
                    tone: 'gold',
                    action: 'Open the vault',
                    facts: [
                        { k: 'Scheme', v: "100' — Universal Hybrid + Q-Day Escape (live on mainnet)" },
                        { k: 'PQ key', v: 'SLH-DSA-SHA2-128s (FIPS 205) · stateless · SHA-256 only' },
                        { k: 'Locks', v: 'Withdraw = Schnorr AND SLH-DSA · Escape = SLH-DSA only' },
                        { k: 'Status', v: 'Live · keys from your wallet seed · every spend VM-gated' },
                    ],
                },
                {
                    id: 'cashshuffle',
                    suite: '03',
                    name: 'CashShuffle',
                    tagline: 'Equal-output shuffles over Nostr. The lowest ephemeral pubkey coordinates; blame aborts before broadcast.',
                    status: 'Protocol live',
                    tone: 'gold',
                    action: 'Shuffle round',
                    facts: [
                        { k: 'Transport', v: 'NIP-59 gift wrap (kind 1059) + NIP-44 v2' },
                        { k: 'Coordinator', v: 'Lowest ephemeral pubkey — no server' },
                        { k: 'Abort', v: 'N-1 blame, before broadcast' },
                        { k: 'Status', v: 'Live · NIP-42 relay opt-in' },
                    ],
                },
                {
                    id: 'cashfusion',
                    suite: '02',
                    name: 'CashFusion',
                    tagline: 'No pool, no coordinator server. Peers self-elect; relays carry sealed mail.',
                    status: 'Nostr only',
                    tone: 'gold',
                    action: 'Fusion round',
                    facts: [
                        { k: 'Coordinator', v: 'None — the lowest ephemeral pubkey per round' },
                        { k: 'Transport', v: 'NIP-59 gift wrap (kind 1059) + NIP-44 v2' },
                        { k: 'Pool', v: 'None — no existing CashFusion pool' },
                        { k: 'Gates', v: 'G1, G2a, G2b, G3, G3L passed · G4 pending' },
                    ],
                },
            ],

            /* The CashFusion service record (Nostr only — no classic-pool row). */
            cashfusionFacts: [
                { k: 'Coordinator', v: 'None — the lowest ephemeral pubkey per round' },
                { k: 'Transport', v: 'NIP-59 gift wrap (kind 1059) + NIP-44 v2 over Nostr relays' },
                { k: 'Pool', v: 'None — no coordinator server, no existing CashFusion pool' },
                { k: 'Gates', v: 'G1, G2a, G2b, G3, G3L passed · G4 pending' },
            ],

            /* The six-phase round (research §3), with its real status. */
            itinerary: [
                {
                    n: '01', name: 'Announce', state: 'Design', tone: 'muted',
                    detail: 'Peer discovery (kind 22230) is design-only; the harness starts from an explicit peer list.',
                },
                {
                    n: '02', name: 'Election', state: 'Implemented', tone: 'gold',
                    detail: 'Peers sort ephemeral pubkeys; the lowest becomes the round coordinator.',
                },
                {
                    n: '03', name: 'Registration', state: 'Implemented', tone: 'gold',
                    detail: 'Each peer gift-wraps its inputs {txid, vout, value} and output count to the coordinator.',
                },
                {
                    n: '04', name: 'Mixnet', state: 'Implemented', tone: 'gold',
                    detail: 'Outputs are onion-wrapped through every peer; each hop peels a layer and shuffles.',
                },
                {
                    n: '05', name: 'Assembly', state: 'Implemented', tone: 'gold',
                    detail: 'Peers check their outputs, sumOut ≤ sumIn and fee ≤ estBytes × 5 sat/B before signing their own inputs.',
                },
                {
                    n: '06', name: 'Broadcast', state: 'Implemented', tone: 'gold',
                    detail: 'The coordinator broadcasts; any peer may also broadcast as a redundant relay.',
                },
            ],

            /* Measured gate results (research §4). */
            register: [
                { k: '5-party', v: '10 in / 10 out · 1,760 B · fee 5,000 sats · 10/10 signatures verified' },
                { k: '7-party', v: '14/14 signatures verified (the 2-party regression re-passed)' },
                { k: 'Chipnet', v: '2 in / 4 out · 428 B · fee 2,000 sats ≈ 4.7 sat/B — accepted on chain' },
                { k: 'Live relays', v: '10/10 signatures over primal.net, nostr.mom, offchain.pub (dry-run)' },
                { k: 'Relay check', v: 'damus.io + nos.lol — 1/2 connected, delivery confirmed' },
            ],

            /* What the round does NOT give you (research §6). */
            boundaries: [
                'NIP-42 AUTH is not implemented, and damus now advertises it.',
                'Token UTXOs are excluded in v1 — plain P2PKH only.',
                'Amounts remain public on chain; that is the shielded pool’s job.',
                'The 5-participant floor is a design constant, not enforced in round.ts.',
                'Live peer discovery (kind 22230) is design-only.',
                'G4 — a mainnet opt-in beta behind a settings flag — is not built.',
                'Free relays throttle bursts: one connection per peer, 80 ms publish pacing.',
            ],
        }
    },
    computed: {
        /* Button label for the mock round request (the service-card button
           flips to a reset once the demo round has settled). */
        requestLabel() {
            if (this.requestState === 'done') {
                return 'Reset the demo'
            }

            return 'Request a round'
        },
    },
    methods: {
        ...mapActions([
            'displayNotification',
        ]),

        /**
         * Tone → Tailwind classes
         *
         * NOTE: the class strings are literal here (not built by string
         *       concatenation) so Tailwind's source scan emits them.
         */
        toneClass(_tone) {
            if (_tone === 'gold') {
                return 'bg-secondary text-secondary-fg'
            } else if (_tone === 'primary') {
                return 'bg-primary text-primary-fg'
            }

            return 'bg-tab-bg text-fg-muted'
        },

        /**
         * Ring for the Concierge
         */
        ring() {
            this.displayNotification('Front desk · a mock concierge will be with you shortly. (Nothing was sent.)')
        },

        /**
         * Open a Guest Service
         *
         * Swaps the Desk content in place. Leaving a running CashFusion demo
         * clears its timers first (no round survives a door change).
         */
        openService(_id) {
            if (this.requestState === 'asking' || this.requestState === 'round') {
                this.resetRound()
            }

            this.activeService = _id
        },

        /**
         * Close a Guest Service
         *
         * Returns to the landing and clears any demo-round timers.
         */
        closeService() {
            this.resetRound()

            this.activeService = null
        },

        /**
         * Request a Round (DESIGN PREVIEW)
         *
         * Simulates the desk "checking availability", then seats a table and
         * runs the six phases. No relay, coordinator or chain call is made —
         * the timers only advance local UI state.
         */
        requestRound() {
            /* Ignore re-taps while the desk is already asking/seating. */
            if (this.requestState === 'asking' || this.requestState === 'round') {
                return
            }

            /* A settled demo resets from the same button. */
            if (this.requestState === 'done') {
                this.resetRound()

                return
            }

            /* Flip to the asking state. */
            this.requestState = 'asking'

            /* The desk accepts the request and opens the table. */
            this.roundTimer = setTimeout(() => {
                this.openRound()
            }, 900)
        },

        /**
         * Open the Round (DESIGN PREVIEW)
         *
         * Seats the five peers one at a time (the 5-participant design
         * floor), then advances the six itinerary phases on a timer and
         * settles the table with the measured G3 numbers.
         */
        openRound() {
            /* Reset the table state. */
            this.requestState = 'round'
            this.roundPeers = 0
            this.roundPhase = -1

            this.displayNotification('Front desk · seating a table of five (design preview — no relay contacted).')

            /* Seat the peers one at a time. */
            this.peerTimer = setInterval(() => {
                this.roundPeers++

                /* Once the table is full, run the phases. */
                if (this.roundPeers === 5) {
                    clearInterval(this.peerTimer)

                    this.phaseTimer = setInterval(() => {
                        this.roundPhase++

                        /* All six phases complete — settle the table. */
                        if (this.roundPhase >= 6) {
                            clearInterval(this.phaseTimer)

                            this.requestState = 'done'

                            this.displayNotification('Round settled · mockup only — nothing was signed or broadcast.')
                        }
                    }, 1300)
                }
            }, 400)
        },

        /**
         * Reset the Round (MOCKUP)
         *
         * Clears every demo timer and returns the desk to its resting state.
         */
        resetRound() {
            clearTimeout(this.roundTimer)
            clearInterval(this.peerTimer)
            clearInterval(this.phaseTimer)

            this.requestState = null
            this.roundPeers = 0
            this.roundPhase = -1
        },

        /**
         * Phase Tone (MOCKUP)
         *
         * Done phases earn the gold chip; the phase in session runs blue;
         * queued phases stay muted.
         */
        phaseTone(_index) {
            if (_index < this.roundPhase) {
                return 'gold'
            } else if (_index === this.roundPhase) {
                return 'primary'
            }

            return 'muted'
        },

        /**
         * Phase State (MOCKUP)
         *
         * Human label matching `phaseTone` above.
         */
        phaseState(_index) {
            if (_index < this.roundPhase) {
                return 'Done'
            } else if (_index === this.roundPhase) {
                return 'In session'
            }

            return 'Queued'
        },

        /**
         * Coming Soon (preserved from the original Lobby)
         */
        coming() {
            console.log('COMING SOON...')
        },
    },
    beforeUnmount() {
        /* Stop every demo timer (never leave a pending timer behind — the
           Splash/Earn timer leaks were exactly this bug). */
        clearTimeout(this.roundTimer)
        clearInterval(this.peerTimer)
        clearInterval(this.phaseTimer)
    },
}
</script>
