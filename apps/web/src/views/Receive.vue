<template>
    <Modal :label="$t('receive-view.title')" :help="true">
        <!-- RECEIVE ASSET PICKER (owner order 2026-12-11): PUSD, then MUSD,
             then USDCx — the M3 segmented rail. PUSD + MUSD are BCH
             CashTokens and ride the SAME BCH address; USDCx lives on Aleo
             (its receive surface lands with the Aleo account build). -->
        <Tabs :tab="receiveAsset" :tabs="receiveAssets" @tab-change="receiveAsset = $event" />

        <template v-if="receiveAsset !== 'USDCx'">
            <div class="flex-1 pt-[40px] px-[20px] pb-0">
                <QR :value="getAddress('BCH')" />
            </div>

            <div class="text-[22px] leading-[28px] font-normal text-fg text-center mt-[48px] break-all">
                {{displayAddress}}
            </div>

            <div class="text-[14px] leading-[20px] font-medium text-fg-muted text-center mt-[16px] break-all">
                {{getAddress('BCH')}}
            </div>

            <!-- First-time visitors look for a separate "PUSD address" — there
                 is none: CashTokens ride the SAME BCH address. Say it. -->
            <div class="text-[12px] leading-[16px] font-normal text-fg-muted text-center mt-[10px] px-[24px]">
                This ONE address receives BOTH Bitcoin Cash (BCH) and
                {{receiveAsset === 'PUSD' ? 'ParyonUSD (PUSD)' : 'Moria USD (MUSD)'}} — send either to it.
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
    </Modal>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import components. */
import { Button, Footer, Modal, QR, Tabs } from '@/components'

/* The credits formatter for the gas notice (lib — pure, no wasm). */
import { formatCredits } from '@/lib/aleo/account.js'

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

        ...mapGetters('aleo', [
            'getAleoAddress',
            'getUsdcxBalance',
            'isAleoReady',
            'isAleoBusy',
            'getGasState',
            'getCreditsTotalMicro',
        ]),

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

        /* The raw record count rides the store state (a count display, not
            a formatted balance — no getter needed). NOTE: the vuex-shim's
            mapState takes the OBJECT form only (the fn receives the ROOT
            state) — no namespaced two-arg form. */
        ...mapState({
            aleoRecordCount: (state) => state.aleo && state.aleo.recordCount,
        }),

        displayAddress() {
            /* Set abbreviation length. */
            const lenAbbr = 24

            /* Set (un-formatted) address. */
            let formatted = this.getAddress('BCH')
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

            /* The gas check rides the account boot (the owner order
               2026-12-11): fire-and-forget — a failed gas fetch never
               blocks the receive surface (the store surfaced the error). */
            if (this.isAleoReady) {
                this.fetchCredits().catch(() => {})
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

            /* Refresh the gas balance alongside (fire-and-forget — the
               USDCx check must not fail because the gas fetch did). */
            this.fetchCredits().catch(() => {})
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
         * Copy Address
         */
        copyAddress() {
            // console.log('COPY ADDRESS', this.getAddress)

            /* Set clipboard (with current address). */
            this.setClipboard(this.getAddress('BCH'))

            /* Display notification. */
            this.displayNotification('Link copied to clipboard')
        },
    },
    created: function () {
        /* Open a real-time blockchain connection. */
        this.openConn()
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


