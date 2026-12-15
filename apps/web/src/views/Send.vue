<template>
    <!-- NOTE: A legacy "Accept the recommendation?" Concierge popup used to
         render here. It was DEAD CODE: `showConcierge` was initialized false
         and never set true (its only writer was the popup's own `accept`
         handler, whose "Import has been completed" text revealed it as a
         leftover from the retired import flow). Removed 2026-11-15. -->
    <main>
        <Modal :label="$t('send-view.title')" :hideHeader="sendState !== 'idle'">
            <div v-if="sendState === 'sending'">
                <!-- height is calc(100% - 94px): iOS bug with vh -->
                <div class="flex-1 flex flex-col h-[calc(100%-94px)] items-center justify-center pt-[20px] px-[20px] pb-0">
                    <Spinner />

                    <p class="text-[16px] leading-[24px] font-medium text-center">
                        Your payment is being processed, please wait...
                    </p>

                    <!-- The USDCx stage rail (the masked transfer's honest
                         multi-minute progress — the BCH send is single-stage). -->
                    <p v-if="sendAsset === 'USDCx' && usdcxStageLabel" class="text-[12px] leading-[16px] font-medium text-fg-muted text-center mt-[8px] px-[24px]">
                        {{usdcxStageLabel}}
                    </p>
                </div>
            </div>

            <div v-else-if="sendState === 'done'">
                <!-- height is calc(100% - 94px): iOS bug with vh -->
                <div class="flex-1 flex flex-col h-[calc(100%-94px)] items-center justify-center pt-[20px] px-[20px] pb-0">
                    <div style="height: 200px; margin-bottom: 30px;">
                        <Animation type="pay-ok" />
                    </div>

                    <p class="text-[16px] leading-[24px] font-medium text-center">
                        Your payment is complete
                    </p>

                    <!-- The USDCx txid (the BCH flow shows none): private
                         Aleo transfers broadcast instantly but CONFIRM over
                         minutes — the honest post-send note. -->
                    <p v-if="lastTxid" class="text-[12px] leading-[16px] font-normal text-fg-muted text-center mt-[10px] px-[24px] break-all">
                        {{lastTxid}}
                    </p>
                </div>

                <Footer>
                    <Button @click.native="resetSend" label="OK" />
                </Footer>
            </div>

            <div v-else>
                <!-- SEND ASSET PICKER (the USDCx rail, 2026-12-11): BCH is
                     the unchanged default flow; USDCx (Aleo) is the masked
                     transfer panel. The M3 segmented rail — the same Tabs
                     component as Receive. -->
                <Tabs :tab="sendAsset" :tabs="sendAssets" @tab-change="onAssetChange" />

                <!-- ═══ THE USDCx (Aleo) SEND PANEL ═══ -->
                <template v-if="sendAsset === 'USDCx'">
                    <div class="flex-1 flex flex-col pt-[16px] px-[20px] pb-0">
                        <template v-if="isAleoReady">
                            <!-- The honest test-mode badge (chipnet BCH ⇒
                                 Aleo testnet — the same badge as Receive). -->
                            <div v-if="isAleoTestnet" class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px] mx-auto mb-[12px]">
                                ALEO TESTNET
                            </div>

                            <div class="text-[14px] leading-[20px] font-medium text-fg text-center">
                                <template v-if="getUsdcxBalance !== null">USDCx balance: {{getUsdcxBalance}}</template>
                                <template v-else>USDCx balance: not checked yet</template>
                            </div>

                            <!-- THE CONTEXTUAL GAS NOTICE (the owner order
                                 2026-12-11: credits are surfaced ON SEND,
                                 never as a standing surface) — the same M3
                                 banner pair as the Receive view. -->
                            <div v-if="aleoGasState === 'insufficient'" class="rounded-[12px] bg-error-container text-on-error-container px-[16px] py-[14px] mt-[12px]">
                                <div class="text-[14px] leading-[20px] font-medium">
                                    Not enough ALEO (credits) to send USDCx
                                </div>
                                <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                                    Sending USDCx needs ALEO credits for gas.
                                    Acquire ALEO from an exchange that lists
                                    it (Gate.io, MEXC) and withdraw to your
                                    aleo1 address (the Receive tab).
                                </div>
                            </div>
                            <div v-else-if="aleoGasState === 'low'" class="rounded-[12px] bg-secondary-container text-on-secondary-container px-[16px] py-[14px] mt-[12px]">
                                <div class="text-[14px] leading-[20px] font-medium">
                                    Low ALEO balance for gas
                                </div>
                                <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                                    {{aleoCreditsDisplay}} ALEO — enough for
                                    this send, but a few more may exhaust it.
                                </div>
                            </div>

                            <form class="w-full flex-1 flex flex-col justify-center gap-[16px] pt-[8px]" @submit.prevent="">
                                <div>
                                    <label>Recipient (aleo1…)</label>
                                    <input
                                        v-model="usdcxRecipient"
                                        placeholder="aleo1… USDCx recipient address"
                                        type="text"
                                        class="input-base"
                                    />
                                </div>

                                <div>
                                    <label>Amount (USDCx)</label>
                                    <input
                                        v-model="usdcxAmount"
                                        placeholder="0.00"
                                        inputmode="decimal"
                                        type="text"
                                        class="input-base"
                                    />
                                    <div class="text-[12px] leading-[16px] font-normal text-fg-muted mt-[6px]">
                                        USDCx — up to 2 decimals. Sender pays a small flat fee in ALEO credits.
                                    </div>
                                </div>
                            </form>
                        </template>

                        <!-- The honest not-yet state (mirrors Receive). -->
                        <div v-else class="flex-1 flex flex-col items-center justify-center gap-[16px] pt-[24px] px-[24px] pb-[40px]">
                            <div class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px]">
                                {{isAleoBusy ? 'PREPARING ALEO ACCOUNT…' : 'NO WALLET FOUND'}}
                            </div>
                            <div class="text-[14px] leading-[20px] font-normal text-fg-muted text-center">
                                <template v-if="isAleoBusy">
                                    Deriving your Aleo account (first USDCx
                                    open loads the Aleo proving engine —
                                    one-time, ~20 MB).
                                </template>
                                <template v-else>
                                    USDCx sends use a private Aleo account
                                    derived from your wallet — create or
                                    restore a wallet first.
                                </template>
                            </div>
                        </div>
                    </div>

                    <Footer v-if="isAleoReady">
                        <Button
                            @click.native="onSendUsdcx"
                            :disabled="isAleoBusy"
                            :label="isAleoBusy ? 'Preparing…' : 'Send USDCx'"
                            class="double"
                        />
                    </Footer>
                </template>

                <!-- ═══ THE BCH FLOW (unchanged) ═══ -->
                <template v-else>
                <div class="leading-[55px] bg-trinary text-trinary-fg text-center text-[15px] font-semibold">
                    Current balance: {{walletBalance.rounded}} {{walletBalance.unit}}
                </div>

                <div v-if="cameraError || receiver">
                    <div class="flex-1 flex flex-col justify-between pt-[20px] px-[20px] pb-0">
                        <div />

                        <!-- THE SEND-FLIGHT HERO (makeover ruling 1): the fork's
                             inherited `president` Lottie is RETIRED — the nav
                             bar's own paper-plane glyph takes flight along a
                             dashed trajectory, with the carnival brand trio
                             as confetti. Inline SVG, no JS, no Lottie. -->
                        <div class="flex h-[150px] items-center justify-center text-center mb-[15px] short:h-[100px]">
                            <svg class="h-full max-h-[120px] w-auto max-w-[220px]" viewBox="0 0 200 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="A payment taking flight">
                                <!-- The dashed trajectory. -->
                                <path d="M18 96 C58 34, 112 18, 168 26" fill="none" stroke="currentColor" class="text-fg-muted/60" stroke-width="2" stroke-dasharray="1 10" stroke-linecap="round" />
                                <!-- The paper plane (the nav's Send glyph, scaled). -->
                                <g class="text-primary" transform="translate(140,6) rotate(-6) scale(2.4)">
                                    <path d="M21 3.5 3.5 10.2l6.7 3 3 6.7L21 3.5Z" fill="currentColor" />
                                    <path d="M10.2 13.2 21 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                                </g>
                                <!-- The carnival confetti trio. -->
                                <path d="M52 60 Q52 64 56 64 Q52 64 52 68 Q52 64 48 64 Q52 64 52 60 Z" class="fill-brand-teal/80" />
                                <path d="M92 28 Q92 32 96 32 Q92 32 92 36 Q92 32 88 32 Q92 32 92 28 Z" class="fill-brand-gold/80" />
                                <path d="M130 64 Q130 67 133 67 Q130 67 130 70 Q130 67 127 67 Q130 67 130 64 Z" class="fill-brand-coral/80" />
                                <circle cx="70" cy="88" r="2.5" class="fill-brand-teal/60" />
                                <circle cx="112" cy="50" r="2" class="fill-brand-gold/60" />
                                <circle cx="150" cy="88" r="2.5" class="fill-brand-coral/60" />
                            </svg>
                        </div>

                        <Address v-model="receiver" :address="receiver" />

                        <form class="w-full">
                            <label>Amount</label>
                            <Amount
                                :amount="amount"
                                v-on:amount-update="updateAmount"
                                v-on:unit-update="updateUnit"
                                :unit="unit"
                            />

                            <label>Transaction Note</label>
                            <input
                                placeholder="Add an optional note / reference"
                                type="text"
                                v-model="note"
                                class="input-base"
                            />
                        </form>

                        <!-- THE CAULDRON SEND ASSIST (LEG 3 of the BCH
                             abstraction, owner-ruled 2026-12-12): the user is
                             sending BCH the wallet does not hold — offer the
                             PUSD→BCH swap that covers the shortfall. GATED by
                             the engine flag + the active DEX provider's
                             kill-switch (the store's static preference
                             dispatch picks the rail). -->
                        <div v-if="showSwapAssist" class="rounded-[12px] bg-secondary-container text-on-secondary-container px-[16px] py-[14px] mt-[12px]">
                            <div class="text-[12px] leading-[16px] font-medium">
                                Short by {{shortfallBchDisplay}} BCH — swap PUSD for it via {{assistProviderName}}?
                            </div>
                            <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                                <template v-if="assistStage === 'quoted'">
                                    {{assistStableDisplay}} PUSD → {{shortfallBchDisplay}} BCH
                                    (includes the 0.3% pool fee{{assistProviderFeeNote}} —
                                    verified before anything is signed).
                                </template>
                                <template v-else-if="assistStage === 'done'">
                                    Swap sent — the BCH arrives shortly, then send normally.
                                </template>
                                <template v-else-if="assistStage === 'failed'">
                                    <span class="text-error">Swap failed — your PUSD is unchanged.</span>
                                </template>
                                <template v-else>
                                    You hold ParyonUSD (PUSD) — the swap covers the
                                    shortfall plus the network fee.
                                </template>
                            </div>
                            <Button v-if="assistStage === 'idle' || assistStage === 'failed'" @click.native="onQuoteAssist" :label="assistStage === 'failed' ? 'Try again' : 'Get the swap quote'" class="mt-[10px]" />
                            <Button v-else-if="assistStage === 'quoted'" @click.native="onSwapAssist" :disabled="assistBusy" :label="assistBusy ? 'Swapping…' : 'Swap PUSD → BCH'" class="mt-[10px]" />
                        </div>
                    </div>

                    <Footer>
                        <Button @click.native="onSend" label="Send" double />
                        <Button @click.native="zxing" label="Android Scan" double />
                    </Footer>
                </div>

                <div v-else>
                    <!-- height: 450px (alternatives considered: calc(100vh - 225px) | 100%) -->
                    <div class="flex-1 relative bg-scrim overflow-hidden h-[450px] shrink-0" :class="scanner ? 'opacity-100' : 'opacity-0'">
                        <div class="absolute top-0 left-1/2 h-full w-auto -translate-x-1/2">
                            <video id="video-display" autoplay playsinline class="block h-full" />
                        </div>

                        <svg width="204" height="204" xmlns="http://www.w3.org/2000/svg" class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
                            <path
                                class="fill-secondary"
                                d="M167 10V0h26.976c5.523 0 10 4.477 10 10v27h-10V10H167zM36.976 10H10v27H0V10C0 4.477 4.477 0 10
                                0h26.976v10zM167 194h26.976v-27h10v27c0 5.523-4.477 10-10 10H167v-10zm-130.024 0v10H10c-5.523
                                0-10-4.477-10-10v-27h10v27h26.976z" />
                        </svg>
                    </div>
                </div>
                </template>
            </div>
        </Modal>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters } from 'vuex'

/* Import components. */
import {
    Address,
    Amount,
    Animation,
    Button,
    Footer,
    Modal,
    Spinner,
    Tabs
} from '@/components'

/* The USDCx (Aleo) rail's pure edges (no wasm at import — the SDK loads
   lazily inside the libs; Receive.vue already imports formatCredits the
   same way). */
import {
    formatCredits,
    isAleoAddress,
    parseUsdcx,
} from '@/lib/aleo/account.js'

/* The PUSD display formatter (the Cauldron assist's quoted-stable line). */
import { formatPusd } from '@/lib/pusd.js'

/* Import QR Code scanner, with JS worker path. */
import QrScanner from 'qr-scanner'
QrScanner.WORKER_PATH = './js/qr-scanner-worker.min.js'

/* Initialize mobile detection. */
const MobileDetect = require('mobile-detect')

export default {
    components: {
        Address,
        Amount,
        Animation,
        Button,
        Footer,
        Modal,
        Spinner,
        Tabs,
    },
    props: {
        scanned: String,
    },
    data: () => {
        return {
            addresses: [],
            // walletBalance: 0,
            walletBalance: null,

            receiver: null,
            amount: null,
            note: null,
            unit: 'bits',

            /* The send asset (BCH default — the existing flow unchanged;
            USDCx = the masked Aleo transfer panel). */
            sendAsset: 'BCH',
            sendAssets: ['BCH', 'USDCx'],

            /* The USDCx form + progress state. */
            usdcxRecipient: '',
            usdcxAmount: '',
            sendStage: null,
            lastTxid: null,

            /* The Cauldron send-assist state (LEG 3): 'idle' | 'quoting' |
               'quoted' | 'done' | 'failed' + the busy flag + the quoted
               stable cost (PUSD base units). */
            assistStage: 'idle',
            assistBusy: false,
            assistNeededStableBase: null,

            video: null,
            scanner: null,
            camera: null,
            cameraError: false,

            paymentLink: '',

            sendState: null,
        }
    },
    computed: {
        ...mapGetters('concierge', [
            'getParsedInfo',
        ]),

        ...mapGetters('wallets', [
            'getBalance',
        ]),

        ...mapGetters('aleo', [
            'getUsdcxBalance',
            'getUsdcxBalanceMicro',
            'isAleoReady',
            'isAleoBusy',
            'getGasState',
            'getCreditsTotalMicro',
        ]),

        /* The USDCx panel's Aleo state (mirrors Receive's computeds). */
        isAleoTestnet() {
            return this.$store.getters['aleo/getAleoNetwork'] === 'testnet'
        },

        aleoGasState() {
            return this.getGasState
        },

        aleoCreditsDisplay() {
            return formatCredits(this.getCreditsTotalMicro || '0')
        },

        /* The staged progress line (null when idle — the BCH send never
           sets sendStage, so the rail stays hidden for it). */
        usdcxStageLabel() {
            if (this.sendStage === 'scanning') {
                return 'Finding your USDCx records…'
            }

            if (this.sendStage === 'proving') {
                return 'Building your private transfer — this can take a few minutes…'
            }

            if (this.sendStage === 'broadcasting') {
                return 'Broadcasting to Aleo…'
            }

            if (this.sendStage === 'sent') {
                return 'Broadcast complete.'
            }

            return null
        },

        /*
         * Current Balance
         *
         * The wallet balance expressed in the SELECTED (input) unit, compared
         * against the entered amount by the insufficient-funds guard in
         * `onSend`. The balance arrives formatted (`value` scaled to its own
         * display unit), so both legs convert through satoshis using the same
         * multipliers the send pipeline applies. An unknown unit maps to
         * zero, which blocks the send until a valid unit is selected.
         */
        currentBalance: function () {
            /* Unit multipliers (to satoshis) — mirrors the store conversion. */
            const multipliers = {
                SATS: 1,
                SATOSHIS: 1,
                BITS: Math.pow(10, 2),
                MBCH: Math.pow(10, 5),
                BCH: Math.pow(10, 8),
            }

            /* Balance (display) unit + multiplier. */
            const balanceUnit = ((this.walletBalance && this.walletBalance.unit) || '').toUpperCase()
            const balanceMultiplier = multipliers[balanceUnit] || 0

            /* Amount (input) unit + multiplier. */
            const amountUnit = (this.unit || '').toUpperCase()
            const amountMultiplier = multipliers[amountUnit] || 0

            /* Validate units. */
            if (!balanceMultiplier || !amountMultiplier) {
                return 0
            }

            /* Convert (displayed balance -> satoshis) -> (input unit). */
            return ((this.walletBalance.value || 0) * balanceMultiplier) / amountMultiplier
        },

        /* LEG 3 — the Cauldron send assist. GATED by the engine flag
           (cauldron/isEngineEnabled): LIVE since the T-D acceptance
           passed (2026-12-15) — the card renders on a real shortfall. */
        isCauldronEnabled() {
            return this.$store.getters['cauldron/isEngineEnabled'] === true
        },

        /* The BCH send math (satoshis): the entered amount (in the input
           unit) + the app's standard fee estimate, vs the spendable
           balance (converted from the balance display unit). */
        bchSendMath() {
            if (this.sendAsset !== 'BCH') {
                return { neededSats: 0n, balanceSats: 0n }
            }

            /* Unit multipliers (to satoshis) — the currentBalance table. */
            const multipliers = {
                SATS: 1,
                SATOSHIS: 1,
                BITS: Math.pow(10, 2),
                MBCH: Math.pow(10, 5),
                BCH: Math.pow(10, 8),
            }

            /* Amount (input) unit + multiplier. */
            const amountUnit = (this.unit || '').toUpperCase()
            const multiplier = multipliers[amountUnit] || 0
            const amount = Number(this.amount) || 0

            if (!multiplier || amount <= 0) {
                return { neededSats: 0n, balanceSats: 0n }
            }

            /* The spendable balance + the need, both in satoshis (the fee
               estimate mirrors the send pipeline's byte-count default). */
            const balanceSats = BigInt(Math.round(this.currentBalance * multiplier))
            const neededSats = BigInt(Math.round(amount * multiplier) + 226)

            return { neededSats, balanceSats }
        },

        /* The BCH send shortfall in satoshis (the assist's trigger): zero
           when the wallet already covers the send. */
        bchShortfallSats() {
            const { neededSats, balanceSats } = this.bchSendMath

            return neededSats > balanceSats ? neededSats - balanceSats : 0n
        },

        /* Whether the assist card shows (engine-gated + a real shortfall
           + a receiver in hand). */
        showSwapAssist() {
            return this.isCauldronEnabled
                && this.bchShortfallSats > 0n
                && !!this.receiver
        },

        /* The shortfall as a compact BCH display string. */
        shortfallBchDisplay() {
            return String(Number(this.bchShortfallSats) / 1e8)
        },

        /* The active DEX's display name (the store's dispatch — the
           card never claims the wrong rail). */
        assistProviderName() {
            return this.$store.getters['cauldron/activeDexProvider'] === 'guanaco'
                ? 'Guanaco'
                : 'Cauldron'
        },

        /* The fee note (the Cauldron Router charges its own fee; the
           Guanaco client-side rail carries the pool fee only). */
        assistProviderFeeNote() {
            return this.$store.getters['cauldron/activeDexProvider'] === 'guanaco'
                ? ''
                : ' + a small router fee'
        },

        /* The quoted stable cost as a PUSD display string (the 2-decimal
           stablecoin edge). */
        assistStableDisplay() {
            return this.assistNeededStableBase === null
                ? '…'
                : formatPusd(this.assistNeededStableBase)
        },
    },
    methods: {
        ...mapActions([
            'displayError',
        ]),

        ...mapActions('wallets', [
            'sendCrypto',
        ]),

        ...mapActions('aleo', [
            'initAleo',
            'scanUsdcx',
            'fetchCredits',
            'sendUsdcx',
        ]),

        ...mapActions('cauldron', [
            'quoteSendAssist',
            'performSendAssist',
        ]),

        /**
         * The asset-tab switch: stop the BCH camera when leaving the BCH
         * tab (the stream would otherwise stay live with the panel gone),
         * then derive/warm the Aleo account on the USDCx side.
         */
        onAssetChange(asset) {
            this.sendAsset = asset

            if (asset === 'USDCx') {
                /* The same camera teardown the scanner's own setReceiver
                   does (the QR stream must not outlive its panel). */
                if (this.camera) {
                    this.camera.stop()
                    this.camera = null
                }

                if (this.scanner) {
                    this.scanner.destroy()
                    this.scanner = null
                }

                this.ensureAleoAccount()
            }
        },

        /**
         * Ensure the Aleo account + the panel's data (the Receive-tab
         * pattern): derive on demand (the first call loads the SnarkVM
         * wasm), then fire-and-forget the USDCx balance + gas scans.
         */
        async ensureAleoAccount() {
            if (this.sendAsset !== 'USDCx') return
            if (this.isAleoReady || this.isAleoBusy) return

            await this.initAleo()

            /* The balance + gas scans ride the account boot — a failed
               fetch never blocks the panel (the store surfaced it). */
            if (this.isAleoReady) {
                this.scanUsdcx().catch(() => {})
                this.fetchCredits().catch(() => {})
            }
        },

        /**
         * SEND USDCx — parse + validate locally (the honest pre-flight
         * messages), then the store action drives the staged pipeline
         * (scan → prove → broadcast). Errors already surface through
         * displayError in the store; the view resets its state.
         */
        async onSendUsdcx() {
            let amountMicro

            try {
                amountMicro = parseUsdcx(this.usdcxAmount)
            } catch (error) {
                return this.displayError(error.message)
            }

            const recipient = (this.usdcxRecipient || '').trim()

            if (!isAleoAddress(recipient)) {
                return this.displayError('Enter a valid aleo1… USDCx recipient address')
            }

            /* The balance pre-flight (the store's record-level check is
               the real gate — this is the honest fast rejection). */
            const balanceMicro = this.getUsdcxBalanceMicro

            if (balanceMicro !== null && BigInt(balanceMicro) < amountMicro) {
                return this.displayError('Insufficient USDCx')
            }

            this.sendStage = 'scanning'
            this.sendState = 'sending'

            try {
                const result = await this.sendUsdcx({
                    recipient,
                    amountMicro,
                    onStage: (stage) => { this.sendStage = stage },
                })

                this.lastTxid = result.txid
                this.sendState = 'done'
            } catch (_error) {
                /* displayError already informed the user (the house
                   pattern) — reset to the form. */
                this.sendState = 'idle'
                this.sendStage = null
            }
        },

        /**
         * LEG 3 — quote the shortfall swap (read-only; nothing moves).
         * The store action gates itself (engine flag + mainnet); the view
         * only renders its result.
         */
        async onQuoteAssist() {
            this.assistStage = 'quoting'
            this.assistNeededStableBase = null

            try {
                const result = await this.quoteSendAssist({
                    neededSats: this.bchSendMath.neededSats,
                    availableSats: this.bchSendMath.balanceSats,
                })

                /* Covered (the amount input changed since the card showed)
                   or an engine gate — back to idle; the card hides itself
                   when the shortfall disappears. */
                if (!result || result.reason === 'covered' || !result.quote) {
                    this.assistStage = 'idle'
                    return
                }

                this.assistNeededStableBase = result.neededStableBase
                this.assistStage = 'quoted'
            } catch (_error) {
                this.displayError((_error && _error.message) || 'Could not get a swap quote.')
                this.assistStage = 'failed'
            }
        },

        /**
         * LEG 3 — perform the shortfall swap (build → VERIFY → sign →
         * broadcast, all inside the store action). The store surfaces its
         * own errors; the done/failed rails carry the view state. On done,
         * the balance display refreshes so the send can proceed.
         */
        async onSwapAssist() {
            this.assistBusy = true

            try {
                /* The store action is FAIL-CLOSED (it never rejects on a
                   failed swap — it returns { performed: false } after its
                   own displayError) — branch on the RESULT. */
                const result = await this.performSendAssist({
                    neededSats: this.bchSendMath.neededSats,
                    availableSats: this.bchSendMath.balanceSats,
                })

                if (result && result.performed === true) {
                    this.assistStage = 'done'

                    /* Refresh the balance display so the send can proceed
                       (the bought BCH lands at the wallet's own address). */
                    const balance = await this.getBalance('BCH', 'USD')

                    if (balance) {
                        this.walletBalance = balance
                    }
                } else {
                    /* displayError already informed the user (the store's
                       fail-closed path) — the failed rail handles the view
                       state. */
                    this.assistStage = 'failed'
                }
            } catch (_error) {
                /* Safety net (unexpected rejections — the house pattern). */
                this.assistStage = 'failed'
            } finally {
                this.assistBusy = false
            }
        },

        /**
         * Initialize Scan Data
         *
         * For Android devices, we will use ZXing to scan QR Codes.
         * This is the return data from the app.
         */
        initScanData() {
            /* Parse the query string for shortcut. */
            if (window.location && window.location.search) {
                /* Set param (remove &). */
                const param = window.location.search.substr(1)

                if (param.slice(0, 4) === 'scan') {
                    const address = decodeURIComponent(param.slice(5))
                    console.log('PAY SCAN ADDRESS', address)

                    // FIXME: Validate bitcoin cash address

                    /* Set receiver. */
                    this.receiver = address
                }
            }
        },

        /**
         * Zebra Crossing (QR Code) Scanner
         *
         * This works best with Google Chrome, but also works well with:
         *     1. Brave
         *     2.
         *     3. ...
         *
         * The target `zxing:` URI works well with:
         *     1. DuckDuckGo
         *     2. ...
         *
         * This DOES NOT work at all with:
         *     1. LineageOS' Browser
         *     2. ...
         *
         * TODO: Continue testing ALL Android browser options;
         *       then implement an auto-detection / guide for the BEST UX.
         */
        zxing() {
            /* Set domain. */
            // FIXME: Pull this from the current url.
            const domain = 'https://nightly.nito.cash'

            /* Set url. */
            const url = `http://zxing.appspot.com/scan?ret=${domain}?scan={RAWCODE}&SCAN_FORMATS=QR_Code`

            /* Set target. */
            // NOTE: Skips the UI "Open with..." selection;
            //       however, this will fail if app is NOT installed.
            // const target = `zxing://scan/?ret=${domain}?scan={RAWCODE}&SCAN_FORMATS=QR_Code`

            // FIXME: Make sure that we can support Payment URLs (BIP-70).
            window.open(encodeURI(url))

            /* Close the current window. */
            // FIXME: Is there any way to make this work??
            window.close()
        },

        onSend() {
            // console.log('SENDING', this.amount)

            if (this.amount > this.currentBalance) {
                return this.displayError('Insufficient funds')
            }

            /* Show the processing state while the transaction is built +
               signed + broadcast. */
            this.sendState = 'sending'

            /* Send crypto. The action resolves once the broadcast settles
               (and rejects after it has warned the user), so this drives the
               'sending' -> 'done' / 'idle' (send) states. */
            this.sendCrypto({
                receiver: this.receiver,
                amount: this.amount,
                unit: this.unit,
            }).then(() => {
                /* Payment complete (pay-ok animation + OK button). */
                this.sendState = 'done'
            }, (_error) => {
                /* Failure (broadcast errors were already warned by the
                   store; pre-broadcast failures were not) — reset. */
                this.sendState = 'idle'

                console.error(_error) // eslint-disable-line no-console
            }).catch((_error) => {
                /* Safety net (errors thrown inside the handlers above). */
                this.sendState = 'idle'

                console.error(_error) // eslint-disable-line no-console
            })
        },

        onPaste(_value) {
            console.log('ON PASTE', _value)
            // const data = (event.clipboardData || window.clipboardData).getData('text')
            // const result = parseLink(data)
            // if (result) {
            //     setReceiver(result)
            // }
        },

        resetSend() {
            /* Reset (send) state to idle. */
            this.sendState = 'idle'

            /* Reset the USDCx progress state (inert for the BCH flow). */
            this.sendStage = null
            this.lastTxid = null

            /* Redirect to dashboard. */
            this.$router.push('dashboard')
        },

        updateAmount(_amount) {
            // console.log('UPDATING AMOUNT', _amount)

            /* Update amount. */
            this.amount = _amount
        },

        /**
         * Update Unit
         */
        updateUnit(_unit) {
            // console.log('UPDATING UNIT', _unit)

            /* Update unit. */
            this.unit = _unit
        },

        setReceiver(_result) {
            // console.log('SET RECEIVER', _result)

            /* Set receiver. */
            this.receiver = _result

            if (this.camera) {
                this.camera.stop()
                this.camera = null
            }

            if (this.scanner) {
                this.scanner.destroy()
                this.scanner = null
            }
        },

        /**
         * Start Scanner
         *
         * NOTE: This DOES NOT work on any of the Android devices tested.
         *       However, it DOES work well on all iOS devices tested.
         */
        async startScanner () {
            console.log('SCANNER')

            try {
                navigator.getUserMedia =
                    navigator.getUserMedia ||
                    navigator.webkitGetUserMedia ||
                    navigator.mozGetUserMedia ||
                    navigator.msGetUserMedia

                if (!navigator.mediaDevices.getUserMedia && !navigator.getUserMedia) {
                    this.cameraError = true
                } else {
                    /* Initialize video element. */
                    this.video = document.getElementById('video-display')

                    this.scanner = new QrScanner(this.video, (_data) => {
                        console.log('SCANNER DATA', _data)

                        // FIXME: Build a new link parser
                        const result = _data
                        // const result = parseLink(_data)

                        /* Validate (scanner) result. */
                        if (result) {
                            this.setReceiver(result)
                        }
                    })

                    /* Start scanner. */
                    await this.scanner.start()
                }
            } catch (err) {
                console.error(err) // eslint-disable-line no-console

                this.cameraError = true

                /* NOTE (audit A6, 2026-12-14): NO re-throw — a missing or
                   denied camera is an ENVIRONMENT condition, not an app
                   error; the old `throw new Error(err)` ("GlitchTip alert")
                   surfaced as an UNCAUGHT pageerror on every camera-less
                   device while the graceful cameraError fallback above had
                   ALREADY handled the UX. The console.error stays for the
                   devtools trail. */
            }
        },

    },
    created: async function () {
        /* Initialize balance display (values). */
        this.walletBalance = {
            value: 0,
            rounded: 0,
            unit: '',
            fiat: 0
        }

        /* Retrieve current (wallet) balance. NOTE: null pre-setup (no
           accounts yet) — keep the zero-initialized display object so the
           template never reads `.rounded` of null (mirrors Dashboard). */
        const balance = await this.getBalance('BCH', 'USD')

        if (balance) {
            this.walletBalance = balance
        }
    },
    mounted: function () {
        /* Initialize send state. */
        this.sendState = 'idle'

        console.log('SCANNED', this.scanned)

        /* Retrieve mobile device properties. */
        const md = new MobileDetect(window.navigator.userAgent)

        /* Validate mobile device camera limits. */
        if (md.os() === 'AndroidOS') {
            this.receiver = 'loading ZXing scanner...'

            // alert('Opening ZXing...')
            //
            // window.open('zxing://scan/?ret=https://nightly.nito.cash?scan={CODE}&SCAN_FORMATS=QR_Code')
        } else {
            /* Start scanner. */
            this.startScanner()
        }

        /* Retrieve (scanned) receiver (the Android ZXing `?scan=` flow;
           called here so it also wins over the loading placeholder). */
        this.initScanData()

        /* Prefill the receiver from the (concierge) `to` query parameter
           (eg. the Spend screen's parsed payment details). */
        if (this.$route.query.to) {
            this.receiver = String(this.$route.query.to)
        }

        /* The USDCx panel's account warm-up (a no-op on the BCH default
           tab — the asset watcher re-arms it on every switch). */
        this.ensureAleoAccount()
    },
    watch: {
        /* Re-arm when the asset tab switches TO USDCx (the account derives
           once per session; subsequent switches are a cheap ready check). */
        sendAsset: {
            handler() {
                this.ensureAleoAccount()
            },
        },
    },
    beforeUnmount() {
        /* Cleanup camera. */
        if (this.camera) {
            this.camera.stop()
            this.camera = null
        }

        /* Cleanup scanner. */
        if (this.scanner) {
            this.scanner.destroy()
            this.scanner = null
        }
    }
}
</script>


