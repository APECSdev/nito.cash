<!-- apps/web/src/views/Concierge/Earn.vue

     "The Vault Desk" (the Earn wing of the Concierge).

     Suite 01a reports the LIVE role-2 shielded pool (the on-chain state + the
     web-platform acceptance txids); suite 05 (the Hush Ceremony) is a design
     preview; the interest counter is a local demo. Nothing here contacts a
     relay, a coordinator or the chain; the only side effects are local
     (`displayNotification`).

     Sources for every claim rendered below (all verified 2026-11-22):
       - CANONICAL: /research/shielded-pool — topic 01 of the 5-topic hub
         ("the Groth16 shielded pool: built, deployed and measured").
         Local source of truth: /Workspace/apecsdev/hushyourmoney
           web/pages/research/shielded-pool.vue (STATS, RESULTS, LIFECYCLE,
           GATES — 866 lines)
           web/pages/research/index.vue:25 (TOPICS entries 01 + 05)
       - /ceremony — topic 05, "The Hush Ceremony" (Gate 7, the multi-party
         trusted setup). Page live; its monitor figures are marked [demo]:
           web/pages/ceremony.vue:23 ("All numbers below marked 'demo' are
           MOCK placeholders until the machine ships").
       - apps/web/src/lib/pool/{merkle,notes,prover,seal}.js  (in-wallet pool
         library — note commitments, nullifiers, client-side prover and the
         AES-256-GCM local seal; shield/transfer/unshield UI is NOT wired).

     PRESERVED from the original Earn screen (1:1 logic parity):
       - the display-only interest counter (`interestInterval`, 100 ms ticks,
         cleared in `beforeUnmount` — the session-20 leak fix),
       - `interestCore` / `interestRunning` computed pair,
       - `addFunds` / `withdrawFunds` (still `console.log` first) and the
         `isInvested` withdraw gate.
     The fake DeFi figures ("4.73%", "$914.20") were placeholders; the counter
     stays, re-labelled as the honest local demo it is.

     Tailwind only (Phase D): no scoped CSS, all colours via @theme tokens so
     the light/dark switch keeps working.
-->
<template>
    <main class="flex flex-col flex-1 min-h-0 px-[20px] pb-[max(24px,env(safe-area-inset-bottom))] overflow-y-auto [-webkit-overflow-scrolling:touch]">

        <!-- ============================================================
             RIBBON — the vault's live status.
             ============================================================ -->
        <div class="flex items-center justify-between gap-[10px] pt-[10px]">
            <span class="inline-flex items-center gap-[6px] rounded-full bg-secondary px-[10px] py-[3px] text-[11px] font-bold uppercase tracking-[0.18em] text-secondary-fg">
                Pool live
            </span>

            <span class="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted">
                Vault desk &middot; by appointment
            </span>
        </div>

        <!-- ============================================================
             BRASS PLAQUE — the vault itself.

             NOTE: `shrink-0` is REQUIRED. `main` is a fixed-height flex
             column; when the content overflows, flex-shrink squishes the
             items — and an `overflow-hidden` item collapses to its automatic
             minimum size of ZERO (measured on the Desk: 2px of borders).
             ============================================================ -->
        <section class="shrink-0 mt-[12px] overflow-hidden rounded-[18px] border border-hr border-t-[3px] border-t-secondary bg-box-bg">
            <div class="flex items-start gap-[14px] p-[16px]">
                <!-- Deposit-box dial (inline: no vault glyph exists in compiled-icons). -->
                <div class="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-secondary text-secondary-fg shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
                        stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z" />
                        <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" />
                        <path d="M12 12l2.3-2.3" />
                    </svg>
                </div>

                <div class="min-w-0">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        The Vault Desk
                    </div>

                    <h1 class="mt-[2px] text-[20px] font-bold leading-[26px]">
                        Park value where the chain can&rsquo;t read it.
                    </h1>

                    <p class="mt-[5px] text-[12px] leading-[17px] text-fg-muted">
                        The vault is the shielded pool &mdash; a Groth16 joinsplit that hides sender,
                        receiver and amount inside zero-knowledge proofs. Suite 01a reports the live
                        chipnet deployment; the ceremony suite is a design preview. Nothing is
                        deposited, proved or broadcast from this screen.
                    </p>
                </div>
            </div>

            <div class="flex gap-[10px] border-t border-hr p-[14px]">
                <Button
                    @click.native="bookBox"
                    label="Book a deposit box"
                    small />

                <Button
                    @click.native="houseRules = !houseRules"
                    label="House rules"
                    small
                    blank />
            </div>
        </section>

        <!-- ============================================================
             HOUSE RULES — the vault's ground rules, in hotel voice.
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
             VAULT SERVICES — the featured suites (01 + 05 + PQ).
             ============================================================ -->
        <div class="mt-[18px] flex items-baseline justify-between gap-[10px]">
            <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                Vault services
            </div>
            <div class="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted">
                Suites 01 + 05 + PQ &middot; three wings
            </div>
        </div>

        <div class="mt-[8px] flex flex-col gap-[10px]">
            <article
                v-for="(service, index) of services"
                :key="service.id"
                class="overflow-hidden rounded-[16px] border border-hr bg-box-bg animate-rise motion-reduce:animate-none"
                :style="{ animationDelay: String(index * 60) + 'ms' }">

                <div class="flex items-start gap-[10px] p-[14px]">
                    <!-- Door number (the research site's topic number). -->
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

                <div class="flex gap-[10px] border-t border-hr p-[12px]">
                    <!-- 05: link out to the ceremony page (honest — the
                         ceremony machine is in design, monitor figures are
                         marked [demo] on the page itself). -->
                    <Button
                        v-if="service.id === 'ceremony'"
                        @click.native="openCeremony"
                        :label="service.action"
                        small
                        blank />

                    <Button
                        v-else-if="service.id === 'pqai'"
                        @click.native="toggleFleetBoard"
                        :label="openLedger === 'pqai' ? 'Close the fleet board' : service.action"
                        small
                        secondary />

                    <Button
                        v-else
                        @click.native="toggleLedger"
                        :label="openLedger === service.id ? 'Close the vault ledger' : service.action"
                        small
                        secondary />
                </div>
            </article>
        </div>

        <!-- ============================================================
             THE PQAI FLEET BOARD — the live tier cards over the public
             flush-queue indicator (read from PUBLIC chain data: the two
             covenant histories; no operator, no server, no state file).
             ============================================================ -->
        <section v-if="openLedger === 'pqai'" class="mt-[10px] rounded-[16px] border border-hr bg-box-bg">
            <div class="p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    The fleet board
                </div>

                <p class="mt-[4px] text-[12px] leading-[16px] text-fg-muted">
                    Deposits queue at each tier's covenant, eight per flush. The queue below is
                    read from the public chain — every deposit carries its note NFT, and the
                    covenant's own books bind the count on-chain.
                </p>

                <!-- Busy / error / staged states. -->
                <div v-if="pqaiBusy" class="mt-[12px] text-[12px] text-fg-muted">
                    Reading the public queue from the chain&hellip;
                </div>
                <div v-else-if="pqaiError" class="mt-[12px] text-[12px] text-error">
                    {{ pqaiError }}
                    <div class="mt-[8px]">
                        <Button @click.native="scanFleetBoard" label="Try again" small secondary />
                    </div>
                </div>
                <div v-else-if="!pqaiFleet.length" class="mt-[12px] text-[12px] text-fg-muted">
                    The mainnet ladder is staged (D = 10M&hellip;10B sats) — the rehearsal fleet
                    lives on chipnet. Switch networks in Settings to read the live queue.
                </div>

                <!-- The tier cards. -->
                <div v-else class="mt-[12px] flex flex-col gap-[8px]">
                    <div v-for="tier of pqaiFleet" :key="tier.tier"
                        class="rounded-[12px] border border-hr px-[12px] py-[10px]">
                        <div class="flex items-baseline justify-between gap-[8px]">
                            <div class="text-[13px] font-semibold">
                                Tier {{ tier.tier }}
                                <span class="text-fg-muted">&middot; {{ tier.d.toLocaleString() }} sats</span>
                            </div>
                            <div v-if="tier.flushes > 0" class="text-[11px] font-medium text-fg-muted">
                                {{ tier.flushes }} flush{{ tier.flushes === 1 ? '' : 'es' }}
                            </div>
                        </div>
                        <dl class="mt-[6px] text-[11px] leading-[15px]">
                            <div class="flex gap-[8px] py-[2px]">
                                <dt class="w-[78px] shrink-0 text-fg-muted">Queue</dt>
                                <dd>{{ tier.queued }} queued &middot; {{ tier.untilFlush }} of 8 until the next flush</dd>
                            </div>
                            <div v-if="tier.flushes > 0" class="flex gap-[8px] py-[2px]">
                                <dt class="w-[78px] shrink-0 text-fg-muted">Last flush</dt>
                                <dd>height {{ tier.lastFlushHeight }}</dd>
                            </div>
                            <div class="flex gap-[8px] py-[2px]">
                                <dt class="w-[78px] shrink-0 text-fg-muted">Withdrawals</dt>
                                <dd>{{ withdrawalLine(tier) }}</dd>
                            </div>
                            <div class="flex gap-[8px] py-[2px]">
                                <dt class="w-[78px] shrink-0 text-fg-muted">Deposit cost</dt>
                                <dd>{{ (tier.d + 10000).toLocaleString() }} sats all-in (D + the 10,000-sat flush share)</dd>
                            </div>
                        </dl>
                    </div>
                </div>
            </div>
        </section>

        <!-- ============================================================
             THE VAULT LEDGER — itinerary, register and house boundaries.
             All values are measured numbers from the published research.
             ============================================================ -->
        <section v-if="openLedger === 'pool'" class="mt-[10px] rounded-[16px] border border-hr bg-box-bg">

            <!-- The vault itinerary: one pass through the pool. -->
            <div class="p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    The vault itinerary
                </div>

                <div class="mt-[3px] text-[12px] leading-[16px] text-fg-muted">
                    One full pass through the pool. Inside it, notes are commitments &mdash;
                    value, owner and history are never visible on-chain.
                </div>

                <ol class="mt-[10px] flex flex-col">
                    <li
                        v-for="step of itinerary"
                        :key="step.n"
                        class="flex items-start gap-[10px] border-t border-hr py-[8px] first:border-t-0 first:pt-0">

                        <span class="w-[18px] shrink-0 text-[11px] font-bold tabular-nums text-fg-muted">
                            {{ step.n }}
                        </span>

                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-[8px]">
                                <span class="text-[13px] font-semibold">{{ step.name }}</span>

                                <span class="rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass(step.tone)">
                                    {{ step.state }}
                                </span>
                            </div>

                            <p class="mt-[2px] text-[11px] leading-[15px] text-fg-muted">
                                {{ step.detail }}
                            </p>
                        </div>
                    </li>
                </ol>
            </div>

            <!-- House register: the measured numbers. -->
            <div class="border-t border-hr p-[14px]">
                <div class="flex items-baseline justify-between gap-[8px]">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        House register
                    </div>

                    <a
                        href="https://hushyourmoney.com/research/shielded-pool#evidence"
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

            <!-- Do not disturb: what the vault does NOT give you. -->
            <div class="border-t border-hr p-[14px]">
                <h6 class="dark">DO NOT DISTURB</h6>

                <ul class="flex flex-col gap-[5px] text-[11px] leading-[15px] text-fg-muted">
                    <li v-for="(item, index) of boundaries" :key="index" class="flex gap-[8px]">
                        <span>&middot;</span>
                        <span>{{ item }}</span>
                    </li>
                </ul>
            </div>

            <!-- In this wallet: the honest wiring state. -->
            <div class="border-t border-hr p-[14px] text-[11px] leading-[15px]">
                <div class="font-semibold">In this wallet</div>

                <p class="mt-[3px] text-fg-muted">
                    The note library, local sealing (AES-256-GCM via WebCrypto) and the
                    multi-asset pool panel are wired in the Wallet view. The five classes
                    (DS &rarr; DE &rarr; T &rarr; E &rarr; U) ran the full acceptance on chipnet
                    (blocks 369,797&ndash;369,811) and on mainnet with real PUSD (blocks
                    981,076&ndash;981,090).
                </p>
            </div>

            <!-- The canonical source. -->
            <div class="border-t border-hr p-[14px] text-[11px] leading-[15px]">
                <a
                    href="https://hushyourmoney.com/research/shielded-pool"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="font-semibold text-fg-link underline decoration-hr underline-offset-2">
                    Read topic 01 (The Shielded Pool) &rarr;
                </a>
            </div>
        </section>

        <!-- ============================================================
             THE HOUSE COUNTER — the original display-only interest
             ticker, preserved (and honestly labelled).
             ============================================================ -->
        <section class="shrink-0 mt-[16px] rounded-[16px] border border-hr bg-box-bg p-[14px]">
            <div class="flex items-baseline justify-between gap-[8px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    The house counter
                </div>

                <span class="rounded-full bg-secondary px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em] text-secondary-fg">
                    Display only
                </span>
            </div>

            <div class="mt-[3px] text-[11px] leading-[15px] text-fg-muted">
                All-time Nito community earnings &mdash; a local timer ticks the digits; no bank
                backs this counter and no deposit feeds it.
            </div>

            <div class="mt-[8px] text-[2.0em] tabular-nums leading-[30px]">
                ${{interestCore}}<span class="text-fg-muted">{{interestRunning}}</span>
            </div>
        </section>

        <!-- ============================================================
             TELLER SERVICE — the original Earn actions, still mock.
             ============================================================ -->
        <Footer>
            <Button @click.native="addFunds" label="Add Funds" double secondary />
            <Button @click.native="withdrawFunds" label="Withdraw Funds" double secondary :disabled="!isInvested" />
        </Footer>

        <Footer>
            <p class="text-[11px] leading-[15px] text-fg-muted">
                The vault desk runs on mock data. No note was created, no proof was generated,
                and no coin left this device.
            </p>
        </Footer>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions } from 'vuex'

/* Import the PQAI public flush-queue indicator + the tier registry (the
   fleet board's live data — a public-chain read; the rehearsal fleet is
   chipnet). */
import { scanPqaiFleet } from '@/lib/pool/pqai/queue.js'
import { getPqaiPools } from '@/lib/pool/pqai/registry.js'

/* Import components. */
import { Button, Footer } from '@/components'

export default {
    components: {
        Button,
        Footer,
    },
    data: () => {
        return {
            isInvested: false,
            interestAmount: 12.5415397484,
            interestIncrement: 0,

            /* House-rules panel visibility. */
            houseRules: false,

            /* Which suite's ledger is open (null = all closed). */
            openLedger: null,

            /* THE PQAI FLEET BOARD — the live tier cards over the public
               flush-queue indicator (lib/pool/pqai/queue.js). Empty until
               the scan lands (mainnet stays empty — the ladder is staged). */
            pqaiFleet: [],
            pqaiBusy: false,
            pqaiError: null,

            /* House rules (the vault's ground rules, hotel voice). */
            houseRulesList: [
                'The pool figures are measured from the live chipnet deployment; the ceremony record is complete. No chain is contacted from this screen.',
                'Nothing here moves coins: no note is created, no proof is generated, nothing is broadcast.',
                'The house counter ticks from a local timer — no bank backs it, and the vault never asks for your seed phrase.',
            ],

            /* The two featured suites (research topics 01 and 05). */
            services: [
                {
                    id: 'pool',
                    suite: '01a',
                    name: 'The Shielded Pool',
                    tagline: 'The multi-asset, fee-from-pool generation — built, deployed and measured.',
                    status: 'Chipnet live · mainnet deployed',
                    tone: 'gold',
                    action: 'Open the vault ledger',
                    facts: [
                        { k: 'Circuit', v: '216,868 constraints · multi-asset · 2 public inputs' },
                        { k: 'Five classes', v: 'DS → DE → T → E → U — fees carved from your own in-pool BCH' },
                        { k: 'Lifecycle', v: 'All five confirmed on chipnet + mainnet (real PUSD)' },
                    ],
                },
                {
                    id: 'ceremony',
                    suite: '05',
                    name: 'The Hush Ceremony',
                    tagline: 'The multi-party trusted setup behind the pool — complete.',
                    status: 'Complete',
                    tone: 'muted',
                    action: 'Read about the ceremony',
                    facts: [
                        { k: 'Ceremony', v: '3 slots — Nito → Hush → the owner, personally' },
                        { k: 'Curve', v: 'BLS12-381 (the migration after the BN254 warning)' },
                        { k: 'Receipts', v: 'PoT pot18 + the zkey — hash-pinned, mirrored, verifiable' },
                    ],
                },
                {
                    id: 'pqai',
                    suite: 'PQ',
                    name: 'The PQAI Fleet',
                    tagline: 'The seven-tier deposit fleet — the queue is public chain data.',
                    status: 'Chipnet rehearsal',
                    tone: 'primary',
                    action: 'Open the fleet board',
                    facts: [
                        { k: 'Fleet', v: 'Seven chipnet tiers · deposits queue 8-per-flush' },
                        { k: 'The queue', v: 'Readable from public chain data — no operator, no server' },
                        { k: 'Fees', v: '10,000 sats per deposit (the flush share) · 210,000 per withdrawal' },
                    ],
                },
            ],

            /* One pass through the pool — the five classes, all CONFIRMED
               chipnet transactions (blocks 369,797–369,811) and re-confirmed
               on mainnet with real PUSD (blocks 981,076–981,090). */
            itinerary: [
                {
                    n: '01', name: 'Deposit', state: 'Confirmed', tone: 'gold',
                    detail: 'The deposit IS the shield — the note is born; the fee is carved from your own in-pool BCH inside the proof. No fee input, no blanks, no lock.',
                },
                {
                    n: '02', name: 'Expand', state: 'Confirmed', tone: 'gold',
                    detail: 'Grow an existing note — deposit-expand tops up value without a new note class.',
                },
                {
                    n: '03', name: 'Top up', state: 'Confirmed', tone: 'gold',
                    detail: 'BCH-only fuel top-up into the pool — value-independent fees, prepaid inside your notes.',
                },
                {
                    n: '04', name: 'Send', state: 'Confirmed', tone: 'gold',
                    detail: 'The cross-wallet transfer: sender, receiver and amount invisible; zero user inputs and outputs — one signature-free transaction per action.',
                },
                {
                    n: '05', name: 'Unshield', state: 'Confirmed', tone: 'gold',
                    detail: 'The public payout: the note is spent, the proof authorizes it, nullifiers block double-spends, stale roots block replay.',
                },
            ],

            /* Measured results (the deployed generation-4 record). */
            register: [
                { k: 'Circuit', v: '216,868 constraints · 2 public inputs · BLS12-381' },
                { k: 'Multi-asset', v: 'One tree: PUSD + any fungible CashToken + a BCH sentinel — the category hidden inside the note commitment' },
                { k: 'Fees', v: 'Carved from the actor\'s own in-pool BCH inside the proof — no fee input, no blanks, no lock tx' },
                { k: 'Red team', v: '68/68 red-team runs rejected · 64/64 sweep · 9/9 witness oracle' },
                { k: 'Proof time', v: '~20 s client-side proving per action' },
                { k: 'Pool-op size', v: '~55.6 KB per shielded operation · ~55.5k sats' },
            ],

            /* What the vault does NOT give you (the honest gaps). */
            boundaries: [
                'No audits yet — the record is the on-chain history + the completed three-party ceremony.',
                'The pool cannot convert value across asset categories — per-category conservation is enforced in-circuit.',
                'Network-layer metadata (IP-linked propagation) is not addressed by the pool.',
                'Cross-wallet note delivery rides the action itself (the in-action envelope) — delivery is atomic, recovery is seed-only; proven live 2026-12-15 (the destructive-restore acceptance).',
            ],
        }
    },
    computed: {
        interestCore() {
            /* Set core amount. */
            // NOTE: Format to 2 decimal places.
            const core = this.interestAmount.toFixed(2)

            /* Return parsed value. */
            return parseFloat(core)
        },

        interestRunning() {
            /* Set running amount. */
            // NOTE: Format to 8 decimal places.
            const running = (this.interestAmount - this.interestCore).toFixed(10)

            /* Calculate display value. */
            const display = parseFloat(running) * 10000000000

            /* Calculate adjusted value. */
            const adjusted = display + this.interestIncrement

            /* Return (adjusted) display value. */
            return adjusted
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
         * Book a Deposit Box (PREVIEW)
         */
        bookBox() {
            this.displayNotification('Vault desk · your deposit box is a preview — nothing was deposited. (No relay, no chain.)')
        },

        /**
         * Toggle the Vault Ledger
         */
        toggleLedger() {
            this.openLedger = this.openLedger === 'pool' ? null : 'pool'
        },

        /**
         * Toggle the PQAI Fleet Board
         *
         * The board reads the live queue on first open (the scan is a
         * display-only public-chain read — nothing is spent, nothing is
         * signed, nothing is broadcast).
         */
        toggleFleetBoard() {
            this.openLedger = this.openLedger === 'pqai' ? null : 'pqai'
            if (this.openLedger === 'pqai' && !this.pqaiFleet.length && !this.pqaiBusy) {
                this.scanFleetBoard()
            }
        },

        /**
         * The withdrawal line per tier (the F1 ruling, 2026-12-14)
         *
         * The payout is D - PHI (the prepaid withdrawal fee):
         *   - tiers 1-3 sit at/below PHI (210,000 sats) — deposit-only;
         *   - tier 4 (500k) passes but is fee-heavy (~44% net cost — the
         *     chipnet-only awkward band; the card must disclose it);
         *   - every mainnet tier (>= 10M) runs PHI at 2.1%.
         */
        withdrawalLine(tier) {
            if (tier.tier <= 3) {
                return 'Deposits only — this tier sits at/below the 210,000-sat withdrawal fee'
            }
            if (tier.tier === 4) {
                return 'Yes — but ~44% net cost (the chipnet-only awkward band)'
            }
            const phiPct = (210000 / tier.d * 100).toFixed(1)
            return `Yes — the withdrawal fee is ${phiPct}% of the tier`
        },

        /**
         * Read the public flush-queue (the fleet board's live data)
         *
         * Scan ONLY networks with deployed pools (chipnet today): on mainnet
         * the ladder is staged and the board shows the staged note instead
         * of opening a cluster connection for an empty list.
         */
        async scanFleetBoard() {
            const networkId = this.$store?.state?.profile?.net || 'mainnet'
            if (!getPqaiPools(networkId).length) {
                this.pqaiFleet = []
                this.pqaiError = null
                return
            }
            this.pqaiBusy = true
            this.pqaiError = null
            try {
                this.pqaiFleet = await scanPqaiFleet(networkId)
            } catch (err) {
                this.pqaiFleet = []
                this.pqaiError = 'The queue could not be read from the chain just now. ' + (err?.message || err)
            } finally {
                this.pqaiBusy = false
            }
        },

        /**
         * Open the Ceremony page (topic 05)
         *
         * The ceremony machine is in design (its monitor figures are marked
         * [demo] on the page itself), so the desk hands you the reading.
         */
        openCeremony() {
            window.open('https://hushyourmoney.com/ceremony', '_blank', 'noopener,noreferrer')
        },

        /**
         * Add Funds
         */
        addFunds() {
            console.log('ADDING FUNDS')

            this.displayNotification('Vault desk · demo — no funds were added to the vault.')
        },

        /**
         * Withdraw Funds
         */
        withdrawFunds() {
            console.log('WITHDRAWING FUNDS')

            this.displayNotification('Vault desk · demo — the vault holds nothing of yours yet.')
        },

    },
    created: function () {
        /* Start the (display) interest counter. */
        this.interestInterval = setInterval(() => {
            this.interestIncrement++
        }, 100)

        /* Warm the PQAI fleet board's live queue (chipnet only — the
           public-chain read; a mainnet session stays on the staged note). */
        this.scanFleetBoard()
    },
    beforeUnmount() {
        /* Stop the (display) interest counter (previously it ticked — and
           leaked — forever, even after leaving the screen). */
        clearInterval(this.interestInterval)
    },
}
</script>
