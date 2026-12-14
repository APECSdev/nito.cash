<template>
    <Modal :label="$t('receive-view.title')" :help="true">
        <!-- ── THE DEFAULT: SHIELDED PUSD (owner ruling 2026-12-13) ──
             "Receive a Payment" defaults to the SHIELDED pool delivery
             point in OUR NEW FORMAT — the hush1…/hushtest1… bech32m code
             (lib/pool/receive-code.js), NOT the transparent BCH address.
             The transparent + Aleo surfaces moved behind the opt-in
             "Additional assets" reveal below the address. -->
        <template v-if="!showAdditionalAssets">
            <div class="flex-1 flex flex-col pt-[40px] px-[20px] pb-0">
                <template v-if="deliveryPointCode">
                    <div class="rounded-full bg-primary text-primary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px] mx-auto mb-[12px]">
                        SHIELDED PUSD
                    </div>

                    <QR :value="deliveryPointCode" />

                    <div class="text-[13px] leading-[18px] font-medium text-fg text-center mt-[40px] break-all px-[8px]">
                        {{deliveryPointCode}}
                    </div>

                    <div class="mt-[10px] text-center">
                        <Button v-if="deliveryPointCode" @click.native="copyDeliveryPoint"
                            :label="deliveryPointCopied ? 'Copied \u2713' : 'Copy'" />
                    </div>

                    <div class="mt-[10px] text-[12px] font-semibold text-fg-muted text-center">
                        {{ $t('wallet.shielded-receiving-address') }}
                    </div>

                    <div class="mt-[6px] text-[11px] font-medium text-fg-muted leading-[16px] text-center px-[24px]">
                        {{ $t('wallet.receiving-address-note') }}
                    </div>

                    <!-- The honest rail explainer: this code is for SHIELDED
                         pool transfers (the envelope rail) — the transparent
                         rails live in "Additional assets". -->
                    <div class="mt-[14px] text-[12px] leading-[16px] font-normal text-fg-muted text-center px-[24px]">
                        Sender, recipient and amount are all masked on-chain.
                        Other Nito Cash wallets paste this code into a pool
                        transfer — incoming PUSD lands in Wallet → Nito Cash.
                    </div>

                    <!-- The manual incoming check (the Wallet panel's exact
                         pattern): re-runs the passive pool scan on demand. -->
                    <div v-if="multi6Pool" class="mt-[16px] text-center">
                        <Button :label="scanBusy ? 'Checking…' : 'Check for incoming PUSD'" :disabled="scanBusy" @click.native="checkIncoming" />
                        <div v-if="scanReport" class="mt-[6px] text-[11px] font-medium text-fg-muted">{{scanReport}}</div>
                    </div>
                </template>

                <!-- The honest not-yet state (the BCH/USDCx tabs' pattern):
                     no wallet seed → no shielded address. -->
                <div v-else class="flex-1 flex flex-col items-center justify-center gap-[16px] pt-[48px] px-[24px] pb-[40px]">
                    <div class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px]">
                        NO WALLET FOUND
                    </div>
                    <div class="text-[14px] leading-[20px] font-normal text-fg-muted text-center">
                        Your shielded receiving address derives from your
                        wallet — create or restore a wallet first.
                    </div>
                </div>
            </div>

            <!-- THE ADDITIONAL-ASSETS AFFORDANCE (the owner's ruling: "an
                 option BELOW the address") — the Footer sits under the
                 address card; collapsed by default, one click reveals the
                 transparent + Aleo receive surfaces. -->
            <Footer>
                <Button @click.native="showAdditionalAssets = true" label="Additional assets ▾" />
            </Footer>
        </template>

        <!-- ── THE REVEAL: the additional asset surfaces ── -->
        <template v-else>
            <!-- Back to the shielded default (the toggle). -->
            <div class="pt-[12px] px-[20px] text-center">
                <button type="button" class="text-[12px] leading-[16px] font-medium text-primary underline" @click="showAdditionalAssets = false">
                    ▴ Back to shielded PUSD
                </button>
            </div>

            <!-- RECEIVE ASSET PICKER (owner order 2026-12-11): PUSD, then MUSD,
                 then USDCx — the M3 segmented rail. PUSD + MUSD are BCH
                 CashTokens and ride the SAME BCH address; USDCx lives on Aleo
                 (its receive surface lands with the Aleo account build). -->
            <Tabs :tab="receiveAsset" :tabs="receiveAssets" @tab-change="receiveAsset = $event" />

        <template v-if="receiveAsset !== 'USDCx'">
            <div class="flex-1 pt-[40px] px-[20px] pb-0">
                <QR :value="receiveAddress" />
            </div>

            <div class="text-[22px] leading-[28px] font-normal text-fg text-center mt-[48px] break-all">
                {{displayAddress}}
            </div>

            <div class="text-[14px] leading-[20px] font-medium text-fg-muted text-center mt-[16px] break-all">
                {{receiveAddress}}
            </div>

            <!-- TOKEN-AWARE (the forum review 2796/6 ask): the address above
                 is the z… form — the SAME wallet, re-encoded with the
                 CashTokens type bit so token-first sender wallets accept it
                 without an address converter. -->
            <div class="text-[11px] leading-[15px] font-normal text-fg-muted text-center mt-[6px] px-[24px]">
                Token-aware CashAddress — the same wallet, no address converter needed.
            </div>

            <!-- D1 (owner-ruled 2026-12-12): the collapsed line is
                 STABLECOIN-ONLY — first-time visitors look for a separate
                 "PUSD address" and there is none (CashTokens ride the SAME
                 BCH address). The BCH facts moved into the opt-in reveal
                 below. MUSD (the D2 ruling): v2 is not live — the honest
                 coming-soon line, never a "send MUSD now" instruction. -->
            <div class="text-[12px] leading-[16px] font-normal text-fg-muted text-center mt-[10px] px-[24px]">
                <template v-if="receiveAsset === 'PUSD'">
                    Send ParyonUSD (PUSD) to this address — there is no separate PUSD address.
                </template>
                <template v-else>
                    MUSD v2 is coming soon
                </template>
            </div>

            <!-- The D1 affordance: collapsed by default; the reveal carries
                 the SAME-address fact + the auto-swap default + the
                 Cauldron direction line (the owner's signed-off copy). -->
            <button
                type="button"
                class="block mx-auto mt-[10px] text-[12px] leading-[16px] font-medium text-primary underline"
                @click="acceptBchExpanded = !acceptBchExpanded"
            >
                Also want to accept BCH? {{acceptBchExpanded ? '▴' : '▾'}}
            </button>

            <div v-if="acceptBchExpanded" class="rounded-[12px] bg-secondary-container text-on-secondary-container px-[16px] py-[14px] mt-[10px] mx-[24px]">
                <div class="text-[12px] leading-[16px] font-normal text-center">
                    <template v-if="receiveAsset === 'PUSD'">
                        This ONE address receives BOTH Bitcoin Cash (BCH) and
                        ParyonUSD (PUSD) — send either to it.
                    </template>
                    <template v-else>
                        This ONE address receives BOTH Bitcoin Cash (BCH) and
                        CashTokens — MUSD v2 will ride it when it launches.
                    </template>
                </div>
                <div class="text-[12px] leading-[16px] font-normal text-center mt-[6px]">
                    By default, incoming BCH is auto-swapped into PUSD, the
                    first integrated stablecoin (coming with the Cauldron
                    integration — disable in Settings; for advanced users only).
                </div>
                <!-- The classic (token-blind) form — for senders whose
                     tooling only understands the plain q… address: SAME
                     hash, SAME funds (one address, one bit). -->
                <div class="text-[11px] leading-[15px] font-normal text-center mt-[6px] break-all">
                    Classic (token-blind) form: {{getAddress('BCH')}}
                </div>
                <div class="text-[12px] leading-[16px] font-normal text-center mt-[6px]">
                    Swapping between BCH and PUSD?
                    <a href="https://cauldron.quest" target="_blank" rel="noopener noreferrer" class="underline text-primary">cauldron.quest</a>
                </div>
            </div>

            <Footer>
                <Button @click.native="copyAddress" label="Copy shareable link" />
            </Footer>
        </template>

        <!-- USDCx (Aleo) — the REAL receive surface: the deterministic Aleo
             account (derived from THIS wallet's seed; keys local-only) with
             its aleo1 address + QR, plus the Record Scanner Service balance
             check. The account derives on tab-open (initAleo) — the first
             USDCx open loads the official SnarkVM wasm (21.8 MB, lazily). -->
        <template v-else>
            <div class="flex-1 flex flex-col pt-[40px] px-[20px] pb-0">
                <template v-if="isAleoReady">
                    <!-- The honest test-mode badge (only on testnet — the
                         chipnet pattern: chipnet BCH ⇒ Aleo testnet USDCx). -->
                    <div v-if="isAleoTestnet" class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px] mx-auto mb-[12px]">
                        ALEO TESTNET
                    </div>

                    <QR :value="getAleoAddress" />

                    <div class="text-[14px] leading-[20px] font-medium text-fg text-center mt-[40px] break-all">
                        {{getAleoAddress}}
                    </div>

                    <!-- The USDCx balance (micro-units, 6 decimals, displayed
                         2-decimal) + the manual incoming-funds check — the
                         Aleo receive path has no push subscription (the
                         scanner service is a pull index), so the user checks
                         on demand (the pool's check-incoming pattern). -->
                    <div class="text-[12px] leading-[16px] font-normal text-fg-muted text-center mt-[14px]">
                        <template v-if="getUsdcxBalance !== null">
                            USDCx balance: {{getUsdcxBalance}}
                            <template v-if="aleoRecordCount"> · {{aleoRecordCount}} record{{aleoRecordCount === 1 ? '' : 's'}}</template>
                        </template>
                        <template v-else>No USDCx scan yet this session.</template>
                    </div>

                    <!-- THE SHIELD SURFACE (handoff §13.17 — the product gap the
                         funded acceptance exposed): the Circle bridge delivers
                         USDCx PUBLIC (the balances mapping); the private rail
                         starts only after transfer_public_to_private mints the
                         private record. Shown whenever the public balance is
                         known — the SHIELD button appears when there is
                         something to shield. -->
                    <div class="rounded-[12px] bg-secondary-container text-on-secondary-container px-[16px] py-[14px] mt-[16px]">
                        <div class="text-[14px] leading-[20px] font-medium">
                            <template v-if="usdcxPublicBalance !== null">
                                Public USDCx (from the bridge): {{usdcxPublicBalance}}
                            </template>
                            <template v-else>
                                Public USDCx (from the bridge): checking…
                            </template>
                        </div>
                        <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                            Bridge deposits arrive PUBLIC on Aleo — visible to
                            anyone. Shielding converts them into a private record
                            only your wallet can see (a few minutes of proving;
                            the flat fee is paid in ALEO credits).
                        </div>

                        <!-- The idle SHIELD button needs something to shield; the
                             progress/failed rail must SURVIVE the shielded
                             balance's drop to zero (the done rail + txid stay
                             visible until the next shield attempt). -->
                        <Button v-if="shieldStage === 'idle' && usdcxPublicShieldable" @click.native="shieldUsdcx" :disabled="isAleoBusy" label="Shield into the private rail" class="mt-[10px]" />

                        <!-- The staged rail (the Send USDCx pattern) — the
                             honest multi-minute progress. -->
                        <div v-else-if="shieldStage !== 'idle'" class="text-[12px] leading-[16px] font-medium mt-[10px]">
                            <template v-if="shieldStage === 'failed'">
                                <span class="text-error">Shield failed — try again.</span>
                            </template>
                            <template v-else>
                                {{usdcxShieldLabel}}
                                <template v-if="shieldStage === 'sent' && shieldTxid">
                                    <div class="break-all mt-[6px] font-normal text-fg-muted">{{shieldTxid}}</div>
                                </template>
                            </template>
                        </div>

                        <!-- The retry affordance once a shield finished or failed
                             (only when something remains to shield). -->
                        <Button v-if="(shieldStage === 'sent' || shieldStage === 'failed') && usdcxPublicShieldable" @click.native="shieldStage = 'idle'" :disabled="isAleoBusy" :label="shieldStage === 'failed' ? 'Retry shield' : 'Shield more'" class="mt-[10px]" />
                    </div>

                    <!-- THE ALEO GAS NOTICE (the owner order 2026-12-11):
                         PERSISTENT while the state holds — NOT a toast. It
                         shows whenever the wallet's ALEO (credits) balance
                         cannot cover (or can barely cover) future SEND/swap
                         fees — receiving itself is always free (senders
                         pay). Insufficient = the prominent error-container
                         banner; low = the softer secondary-container one. -->
                    <div v-if="aleoGasState === 'insufficient'" class="rounded-[12px] bg-error-container text-on-error-container px-[16px] py-[14px] mt-[16px]">
                        <div class="text-[14px] leading-[20px] font-medium">
                            Not enough ALEO (credits) to send or swap USDCx
                        </div>
                        <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                            Receiving works — senders pay the fees. But moving
                            this USDCx later (sending, swapping, bridging out)
                            needs ALEO credits for gas. Acquire ALEO from an
                            exchange that lists it (Gate.io, MEXC) and withdraw
                            to this same aleo1 address.
                        </div>
                    </div>
                    <div v-else-if="aleoGasState === 'low'" class="rounded-[12px] bg-secondary-container text-on-secondary-container px-[16px] py-[14px] mt-[16px]">
                        <div class="text-[14px] leading-[20px] font-medium">
                            Low ALEO balance for gas
                        </div>
                        <div class="text-[12px] leading-[16px] font-normal mt-[6px]">
                            {{aleoCreditsDisplay}} ALEO — receiving works, but a
                            few more sends/swaps may exhaust it. Top up from an
                            exchange that lists ALEO when convenient.
                        </div>
                    </div>

                    <!-- First-time USDCx recipients: this is NOT the BCH
                         address — USDCx lives on Aleo with its own account. -->
                    <div class="text-[12px] leading-[16px] font-normal text-fg-muted text-center mt-[10px] px-[24px]">
                        USDCx lives on Aleo — this private Aleo address (derived
                        from your wallet) is the USDCx receive address. Senders
                        pay from any USDCx wallet (Alcove, Shield, Ledger).
                    </div>
                </template>

                <!-- The honest not-yet state: no wallet seed → no Aleo
                     account (mirrors the BCH tab's empty state). -->
                <div v-else class="flex-1 flex flex-col items-center justify-center gap-[16px] pt-[48px] px-[24px] pb-[40px]">
                    <div class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px]">
                        {{isAleoBusy ? 'PREPARING ALEO ACCOUNT…' : 'NO WALLET FOUND'}}
                    </div>
                    <div class="text-[14px] leading-[20px] font-normal text-fg-muted text-center">
                        <template v-if="isAleoBusy">
                            Deriving your Aleo account (first USDCx open loads
                            the Aleo proving engine — one-time, ~20 MB).
                        </template>
                        <template v-else>
                            USDCx receive uses a private Aleo address derived
                            from your wallet — create or restore a wallet first.
                        </template>
                    </div>
                </div>
            </div>

            <Footer v-if="isAleoReady">
                <Button @click.native="copyAleoAddress" label="Copy USDCx receive link" />
                <Button @click.native="checkUsdcx" :disabled="isAleoBusy" :label="isAleoBusy ? 'Checking…' : 'Check for incoming USDCx'" class="double" />
            </Footer>
        </template>
        <!-- (closes the USDCx template above; the next one closes the
             ADDITIONAL-ASSETS reveal wrapper — kept un-indented to spare a
             ~200-line re-indent diff.) -->
        </template>
    </Modal>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import components. */
import { Button, Footer, Modal, QR, Tabs } from '@/components'

/* The credits formatter for the gas notice (lib — pure, no wasm). */
import { formatCredits } from '@/lib/aleo/account.js'

/* THE SHIELDED DEFAULT (owner ruling 2026-12-13): the pool delivery point
   (the Wallet panel's exact seam) encoded in OUR format — the bech32m
   hush1…/hushtest1… receive code. Plus the pool registry read (the
   multi6 gate for the manual incoming check). */
import { deriveSpendKey } from '@/lib/pool/notes'
import { deriveDeliveryPoint } from '@/lib/pool/carrier'
import { encodeReceiveCode } from '@/lib/pool/receive-code'
import { getPools } from '@/lib/pool/registry.js'
import { bytesToHex, hexToBytes, tokenAwareCashAddress } from '@/lib/bch/crypto'
import { formatPusd } from '@/lib/pusd'

export default {
    components: {
        Button,
        Footer,
        Modal,
        QR,
        Tabs,
    },
    data: () => {
        return {
            /* The active receive asset (owner order: PUSD, MUSD, then USDCx). */
            receiveAsset: 'PUSD',
            receiveAssets: ['PUSD', 'MUSD', 'USDCx'],

            /* D1: the opt-in "Also want to accept BCH?" reveal — collapsed
               by default (component-local; the collapsed line is
               stablecoin-only per the owner's ruling). */
            acceptBchExpanded: false,

            /* The SHIELD progress (the Send USDCx stage pattern):
               'idle' | 'scanning' | 'proving' | 'broadcasting' | 'sent' |
               'failed' — plus the broadcast txid on done. */
            shieldStage: 'idle',
            shieldTxid: null,

            /* THE SHIELDED DEFAULT: the reveal toggle (collapsed — the
               shielded card IS the receive page) + the delivery point +
               the manual incoming check (the Wallet panel's state). */
            showAdditionalAssets: false,
            deliveryPointHex: '',
            deliveryPointCopied: false,
            scanBusy: false,
            scanReport: null,

            address: null,
            amount: null,
            loading: false,
            receiver: null,
            reference: '',
            timer: null,
            time: 0,
            unit: 'bits',
        }
    },
    computed: {
        ...mapState({
            //
        }),

        ...mapGetters('wallets', [
            'getAddress',
        ]),

        ...mapGetters('profile', [
            'getMasterSeed',
            'getNetwork',
        ]),

        ...mapGetters('pool', [
            'getShieldedBalance',
        ]),

        ...mapGetters('aleo', [
            'getAleoAddress',
            'getUsdcxBalance',
            'getUsdcxPublicBalance',
            'getUsdcxPublicBalanceMicro',
            'isAleoReady',
            'isAleoBusy',
            'getGasState',
            'getCreditsTotalMicro',
        ]),

        /* The SHIELDED receiving address — the delivery point encoded as a
           network-tagged bech32m code (v1, shielded-only). The Wallet
           panel's exact computed. HEX IS TERMINATED: only the code renders. */
        deliveryPointCode() {
            if (!this.deliveryPointHex) return ''

            try {
                return encodeReceiveCode(hexToBytes(this.deliveryPointHex), this.getNetwork)
            } catch (err) {
                console.error('receive-code encode failed:', err) // eslint-disable-line no-console
                return ''
            }
        },

        /* The multi6 pool on the active network (the manual incoming check
           is pool-gated — the Wallet panel's exact gate). */
        multi6Pool() {
            return getPools(this.getNetwork).filter((pool) => pool.variant === 'bls12381-multi6')[0] || null
        },

        /* The test-mode badge (mainnet shows no badge). */
        isAleoTestnet() {
            return this.$store.getters['aleo/getAleoNetwork'] === 'testnet'
        },

        /* The gas-notice state ('insufficient' | 'low' | 'ok' | 'unknown'). */
        aleoGasState() {
            return this.getGasState
        },

        /* The ALEO credits balance as a display string ('0.25'). */
        aleoCreditsDisplay() {
            return formatCredits(this.getCreditsTotalMicro || '0')
        },

        /* The PUBLIC (bridge-delivered) USDCx balance as a display string,
           or null before the first fetch of the session. */
        usdcxPublicBalance() {
            return this.getUsdcxPublicBalance
        },

        /* Whether there is public USDCx to shield (> 0). */
        usdcxPublicShieldable() {
            return this.getUsdcxPublicBalanceMicro !== null
                && BigInt(this.getUsdcxPublicBalanceMicro) > BigInt(0)
        },

        /* The shield progress rail (the Send usdcxStageLabel pattern):
           idle/failed hide behind the button/failed line. */
        usdcxShieldLabel() {
            if (this.shieldStage === 'scanning') {
                return 'Reading your public USDCx balance…'
            }

            if (this.shieldStage === 'proving') {
                return 'Shielding — building your private record, this can take a few minutes…'
            }

            if (this.shieldStage === 'broadcasting') {
                return 'Broadcasting to Aleo…'
            }

            if (this.shieldStage === 'sent') {
                return 'Shield broadcast complete — the record appears in your balance after the next check.'
            }

            return null
        },

        /* The raw record count rides the store state (a count display, not
            a formatted balance — no getter needed). NOTE: the vuex-shim's
            mapState takes the OBJECT form only (the fn receives the ROOT
            state) — no namespaced two-arg form. */
        ...mapState({
            aleoRecordCount: (state) => state.aleo && state.aleo.recordCount,
        }),

        /* The address the transparent token tabs display. PUSD + MUSD are
           BCH CashTokens: the card renders the TOKEN-AWARE z… form (the
           forum review 2796/6 — token-first sender wallets refuse or demand
           a converter for the plain q… form; the z… form is the same hash,
           same funds — lib/bch/crypto's verified one-bit re-encode). Falls
           back to the plain address when conversion is impossible. */
        receiveAddress() {
            const plain = this.getAddress('BCH')

            if (!plain) {
                return plain
            }

            return tokenAwareCashAddress(plain) || plain
        },

        displayAddress() {
            /* Set abbreviation length. */
            const lenAbbr = 24

            /* Set (un-formatted) address. */
            let formatted = this.receiveAddress
            // console.log('FORMATTED', formatted)

            /* Handle pre-setup (no wallet address yet) gracefully. */
            if (!formatted) {
                return ''
            }

            /* Handle `bitcoincash` prefix. */
            if (formatted.indexOf(':') !== -1) {
                // formatted = formatted.split(':')[0] + '\n' + formatted.split(':')[1]
                formatted = formatted.split(':')[1]
            }

            /* Shorten address using `...` in-between. */
            formatted = formatted.slice(0, lenAbbr / 4) +
                ' • ' +
                formatted.slice(lenAbbr / 4, lenAbbr / 2) +
                ' . . . ' +
                formatted.slice(-lenAbbr / 2, -lenAbbr / 4) +
                ' • ' +
                formatted.slice(-lenAbbr / 4)

            /* Return (formatted) address. */
            return formatted
        },
    },
    methods: {
        ...mapActions([
            'displayError',
            'displayNotification',
        ]),

        ...mapActions('blockchain', [
            'closeConn',
            'openConn',
        ]),

        ...mapActions('aleo', [
            'initAleo',
            'scanUsdcx',
            'fetchCredits',
            'fetchUsdcxPublic',
            'convertUsdcx',
        ]),

        /**
         * Ensure the Aleo account (USDCx tab open): derive on demand — the
         * first call loads the SnarkVM wasm; later calls are a cheap ready
         * check. initAleo surfaces its own errors and never rejects.
         */
        async ensureAleoAccount() {
            if (this.receiveAsset !== 'USDCx') return
            if (this.isAleoReady || this.isAleoBusy) return

            await this.initAleo()

            /* The gas check + the PUBLIC USDCx balance ride the account boot
               (the owner order 2026-12-11 + the §13.17 shield surface):
               fire-and-forget — a failed fetch never blocks the receive
               surface (the store surfaced the error). */
            if (this.isAleoReady) {
                this.fetchCredits().catch(() => {})
                this.fetchUsdcxPublic().catch(() => {})
            }
        },

        /**
         * Copy Aleo Address
         */
        copyAleoAddress() {
            /* Set clipboard (with the current Aleo address). */
            this.setClipboard(this.getAleoAddress)

            /* Display notification. */
            this.displayNotification('USDCx receive link copied to clipboard')
        },

        /**
         * Check for incoming USDCx (the Record Scanner pull — the Aleo
         * receive path has no push subscription). Errors already surface
         * through displayError in the store action; catch keeps the click
         * handler itself from unhandling the rejection.
         */
        async checkUsdcx() {
            try {
                await this.scanUsdcx()
            } catch (_error) {
                /* displayError already informed the user. */
            }

            /* Refresh the gas balance + the PUBLIC USDCx balance alongside
               (fire-and-forget — the USDCx check must not fail because an
               aux fetch did). */
            this.fetchCredits().catch(() => {})
            this.fetchUsdcxPublic().catch(() => {})
        },

        /**
         * Shield the PUBLIC USDCx into the private rail
         * (transfer_public_to_private — the §13.17 product gap): defaults
         * to the FULL public balance (the bridge-delivery case). The store
         * action drives the staged pipeline; errors already surface through
         * displayError there — the failed rail line + the reset handle the
         * view state.
         */
        async shieldUsdcx() {
            this.shieldStage = 'scanning'
            this.shieldTxid = null

            try {
                const result = await this.convertUsdcx({
                    onStage: (stage) => { this.shieldStage = stage },
                })

                this.shieldTxid = result.txid
            } catch (_error) {
                /* displayError already informed the user. */
                this.shieldStage = 'failed'
            }
        },

        /**
         * Set Clipboard
         */
        setClipboard(_input) {
            // console.log('SET CLIPBOARD')

            try {
                const textArea = document.createElement('textarea')
                textArea.value = _input
                document.body.appendChild(textArea)

                if (navigator.userAgent.match(/ipad|iphone/i)) {
                    const range = document.createRange()
                    range.selectNodeContents(textArea)

                    const selection = window.getSelection()
                    selection.removeAllRanges()
                    selection.addRange(range)

                    textArea.setSelectionRange(0, 999999)
                } else {
                    textArea.select()
                }

                document.execCommand('copy')
                document.body.removeChild(textArea)

                return true
            } catch (err) {
                console.error(err) // eslint-disable-line no-console

                /* GlitchTip alert. */
                throw new Error(err)
            }
        },

        /**
         * Copy the shielded receiving address (the Wallet panel's exact
         * method — the SeedVault copy idiom).
         */
        copyDeliveryPoint() {
            if (!this.deliveryPointCode) return

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(this.deliveryPointCode).catch(() => {})
            }

            this.deliveryPointCopied = true

            setTimeout(() => { this.deliveryPointCopied = false }, 2000)
        },

        /**
         * The manual incoming-note check (the Wallet panel's exact method):
         * re-runs the passive pool scan so a recipient sitting on the
         * receive page sees a landed transfer. The store surfaces any
         * error; the report line is the success feedback.
         */
        async checkIncoming() {
            if (this.scanBusy || !this.multi6Pool) return

            this.scanBusy = true
            this.scanReport = null

            try {
                const res = await this.$store.dispatch('pool/scanPool', { poolId: this.multi6Pool.id })

                if (res && typeof res === 'object') {
                    this.scanReport = res.received > 0
                        ? `${res.received} new note${res.received === 1 ? '' : 's'} received — balance ${formatPusd(this.getShieldedBalance)} PUSD`
                        : `Up to date — no new notes (${res.actions} pool action${res.actions === 1 ? '' : 's'} scanned)`
                }
            } catch (err) {
                /* The scan error was displayed by the store (displayError). */
                console.error('Incoming check failed:', err) // eslint-disable-line no-console
            } finally {
                this.scanBusy = false
            }
        },

        /**
         * Copy Address
         */
        copyAddress() {
            // console.log('COPY ADDRESS', this.getAddress)

            /* Set clipboard (with the TOKEN-AWARE address the transparent
               card displays — same funds, the sender-wallet-friendly form). */
            this.setClipboard(this.receiveAddress)

            /* Display notification. */
            this.displayNotification('Link copied to clipboard')
        },
    },
    created: async function () {
        /* Open a real-time blockchain connection. */
        this.openConn()

        /* Derive the pool DELIVERY POINT (the shielded receiving address —
           lib/pool/carrier.js) from the SAME domain-separated pool key the
           scan + action flows use (the Wallet panel's exact guarded block).
           Guarded independently — a derivation failure never blocks the
           receive surface (the honest empty state renders instead). */
        if (this.getMasterSeed) {
            try {
                const spendKey = deriveSpendKey(hexToBytes(this.getMasterSeed))

                this.deliveryPointHex = bytesToHex(await deriveDeliveryPoint(spendKey))
            } catch (err) {
                console.error('Delivery point derivation failed:', err) // eslint-disable-line no-console
                this.deliveryPointHex = ''
            }
        }
    },
    mounted: function () {
        /* The USDCx tab derives the Aleo account on demand (never at boot —
           the SnarkVM wasm is 21.8 MB and loads only for USDCx users). */
        this.ensureAleoAccount()
    },
    watch: {
        /* Re-arm when the tab switches TO USDCx (the account derives once
           per session; subsequent switches are a cheap ready check). */
        receiveAsset: {
            handler() {
                this.ensureAleoAccount()
            },
        },
    },
    beforeUnmount() {
        /* Wait 60 seconds, then close the real-time blockchain connection. */
        // setTimeout(() => {
            this.closeConn()
        // }, 60000)
    }
}
</script>


