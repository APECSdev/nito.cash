<template>
    <!-- The title is the wallet's TILE name (the owner's ruling, forum
         2796/6: clicking "My Treasury" must land on a page titled
         "My Treasury" — wallets.js carries the tile names as `title`). -->
    <Modal :label="wallet.title || wallet.name" :help="true">

        <!-- The 2x2 wallet switcher grid is GONE (the owner's ruling,
             forum 2796/6 — "why is there a 4-grid after clicking on a
             selection"): the Dashboard tiles ARE the wallet navigation;
             this modal is the SELECTED wallet's surface, not another
             picker. -->

        <div class="flex-1 pt-[24px] px-[20px] pb-0">

            <!-- ==================== NITO CASH (shielded stablecoins) ==================== -->
            <div v-if="wallet.id === 'nito-cash'">
                <!-- Chipnet-only banner (the view also runs on MAINNET, where
                     real BCH is held — the banner must NOT render there). -->
                <div v-if="getNetwork === 'chipnet'" class="text-[15px] font-semibold text-warning-text text-center">
                    Chipnet development preview — no real value
                </div>

                <!-- THE POOL SURFACE (makeover ruling 6, 2026-12-15): the
                     legacy single-asset "Shielded balance" figure + the raw
                     note/leaf dump are RETIRED — the multi6 generation (the
                     panel below) IS the pool surface: in-pool BCH as a
                     first-class number, per-category token balances, and the
                     five-class flows. The legacy header summed EVERY unspent
                     note's value and formatted it as PUSD — wrong for
                     multi6's raw token units + BCH sentinel notes.
                     Previous-generation (pre-multi6) notes, if any remain,
                     get ONE honest muted line (the sum stays PUSD-correct
                     for the parked-era wallets that hold them today). -->
                <div v-if="getNotes.some(n => !n.spent && n.catHi === undefined)" class="text-[13px] font-medium text-fg-muted text-center mt-[24px] leading-[18px]">
                    {{shieldedBalance}} PUSD in previous-generation notes — read-only;
                    the pool below is the live surface.
                </div>

                <!-- Your shielded receiving address — the delivery point
                     (lib/pool/carrier.js) encoded as a bech32m HUSH code
                     (lib/pool/receive-code.js): checksummed, network-tagged
                     (hush1… on mainnet / hushtest1… on chipnet), and
                     versioned for the future unified format. Share it
                     out-of-band; the PoC has no on-chain registry yet.
                     HEX IS TERMINATED (owner's order 2026-12-15): this is
                     the ONLY form shown and the ONLY form accepted. -->
                <div class="mt-[16px]">
                    <div class="text-[12px] font-semibold text-fg-muted">
                        {{ $t('wallet.shielded-receiving-address') }}
                    </div>
                    <div class="flex items-center justify-between gap-[8px] mt-[4px]">
                        <div class="text-[12px] font-medium text-fg-muted break-all px-[8px]">
                            {{deliveryPointCode || '—'}}
                        </div>
                        <Button v-if="deliveryPointCode" @click.native="copyDeliveryPoint"
                            :label="deliveryPointCopied ? 'Copied \u2713' : 'Copy'" />
                    </div>
                    <!-- What this string IS (the ruled verbiage — the
                         shielded/BCH receive roles made explicit). -->
                    <div class="mt-[6px] text-[11px] font-medium text-fg-muted leading-[16px]">
                        {{ $t('wallet.receiving-address-note') }}
                    </div>
                    <!-- The manual incoming check: re-runs the passive scan (the
                         chain walk + the mailbox fetch) on demand — the
                         recipient does not need to navigate away + back to
                         see a transfer land. -->
                    <div v-if="multi6Pool" class="mt-[8px]">
                        <Button :label="scanBusy ? 'Checking…' : 'Check for incoming PUSD'"
                            :disabled="scanBusy"
                            @click.native="checkIncoming" />
                        <div v-if="scanReport" class="mt-[6px] text-[11px] font-medium text-fg-muted">
                            {{scanReport}}
                        </div>
                    </div>
                </div>

            </div>

            <!-- ==================== THE MULTI6 POOL (the fee-from-pool generation) ==================== -->
            <!-- A DIFFERENT GENERATION from the ARCHIVED role-2 pools: in-pool
                 BCH is a FIRST-CLASS number (the fee is carved from the
                 actor's OWN in-pool BCH inside the proof) — NO fee input, NO
                 lock, NO blanks; the deposit IS the shield. Five classes. -->
            <div v-if="multi6Pool" class="mt-[24px] p-[14px] rounded-[8px] bg-box-bg">
                <div class="flex items-center justify-between gap-[8px]">
                    <div class="text-[13px] font-semibold text-fg">
                        {{multi6Pool.name}}
                    </div>
                    <div class="text-[11px] font-semibold uppercase tracking-wide text-primary whitespace-nowrap">
                        {{multi6Pool.stageLabel}}
                    </div>
                </div>

                <!-- The in-pool balances: BCH first, then per-category tokens. -->
                <div class="mt-[10px] flex flex-wrap items-baseline gap-x-[16px] gap-y-[4px]">
                    <div class="text-[13px] font-semibold text-fg">
                        In-pool BCH: <span class="text-primary">{{multi6Bch}}</span> sats
                    </div>
                    <div v-for="bal in multi6TokenBalances" :key="bal.category" class="text-[13px] font-semibold text-fg">
                        {{bal.amount}} FT <span class="text-fg-muted font-medium">{{bal.label}}</span>
                    </div>
                </div>
                <p v-if="!multi6Notes.length" class="mt-[4px] text-[11px] font-medium text-fg-muted leading-[16px]">
                    No in-pool notes yet — deposit first (a DS onboards a new asset; a DE adds to the pool's holdings).
                </p>

                <!-- The fee line: fixed, carved in-proof — the defining UX of
                     this generation (nothing to size, nothing to pre-fund). -->
                <p class="mt-[6px] text-[12px] font-medium text-fg-muted leading-[18px]">
                    Fee {{multi6Pool.feeSats}} sats per action — carved from your in-pool BCH inside the proof.
                    Deposit asset: {{multi6DepLabel}}
                </p>

                <!-- ADVANCED POOL OPERATIONS (the owner's ruling, forum
                     2796/6): the raw five-class flow surface (DS · DE ·
                     T · E · U + raw token units) is POWER-USER territory —
                     collapsed behind this opt-in disclosure. The balances +
                     the fixed-fee line above stay first-class for everyone. -->
                <button type="button"
                    class="mt-[12px] text-[12px] leading-[16px] font-semibold text-primary underline"
                    @click="advancedPool = !advancedPool">
                    Advanced pool operations (DS · DE · T · E · U) {{advancedPool ? '▴' : '▾'}}
                </button>

                <template v-if="advancedPool">

                <!-- The class picker. -->
                <div class="mt-[12px] flex flex-wrap gap-[6px]">
                    <button v-for="c in multi6Classes" :key="c.id" type="button"
                        class="rounded-full px-[10px] py-[4px] text-[12px] font-semibold"
                        :class="multi6Class === c.id ? 'bg-primary text-primary-fg' : 'bg-fg/8 text-fg'"
                        @click="multi6Class = c.id">
                        {{c.label}}
                    </button>
                </div>

                <!-- The class form. -->
                <p class="mt-[12px] text-[12px] font-semibold text-fg-muted leading-[18px]">
                    {{multi6ClassDescriptions[multi6Class]}}
                </p>

                <label class="block mt-[10px] text-[12px] font-semibold text-fg-muted">
                    {{multi6Class === 'T' ? 'BCH to add (sats)' : 'Amount (raw token units)'}}
                </label>
                <input v-model="multi6Amount" type="text" inputmode="numeric" spellcheck="false"
                    :disabled="multi6Busy"
                    :placeholder="multi6Class === 'T' ? 'e.g. 50000' : 'e.g. 125'"
                    class="mt-[4px] w-full rounded-[8px] border border-input-border bg-input-bg px-[10px] py-[8px] text-[14px] font-semibold text-fg" />

                <template v-if="multi6Class === 'E'">
                    <label class="block mt-[12px] text-[12px] font-semibold text-fg-muted">
                        {{ $t('wallet.recipient-address-label') }}
                    </label>
                    <input v-model="multi6TransferTo" type="text" spellcheck="false"
                        :disabled="multi6Busy"
                        placeholder="hush1… / hushtest1…"
                        class="mt-[4px] w-full rounded-[8px] border border-input-border bg-input-bg px-[10px] py-[8px] text-[12px] font-semibold text-fg break-all" />
                </template>

                <p v-if="multi6Error" class="mt-[10px] text-[12px] font-semibold text-warning-text">
                    {{multi6Error}}
                </p>

                <div class="mt-[12px]">
                    <Button v-if="multi6Pool.walletProverCompatible" :label="multi6SubmitLabel" :disabled="multi6Busy" @click.native="submitMulti6" />
                    <p v-else class="text-[12px] font-semibold text-warning-text leading-[18px]">
                        Read-only in this client — the multi6 lifecycle (DS → T → E → U → DE) is LIVE on Chipnet (the full acceptance passed 2026-12-11). This network's flows open when its per-pool program constants land + an owner-gated acceptance passes.
                    </p>
                </div>

                <div v-if="multi6Stage" class="mt-[10px] text-[12px] font-semibold text-fg-muted break-all">
                    {{multi6Stage}}
                </div>
                <div v-if="multi6Result" class="mt-[10px] text-[12px] font-semibold text-fg-muted break-all">
                    Broadcast — txid {{multi6Result}}
                </div>

                </template>
            </div>

            <!-- ==================== NAKED CASH (transparent stablecoins) ==================== -->
            <div v-else-if="wallet.id === 'naked-cash'">
                <div class="text-[16px] font-semibold text-fg text-center mt-[8px]">
                    Transparent stablecoins
                </div>

                <div class="text-[32px] font-semibold text-fg text-center mt-[8px]">
                    {{pusdBalance}} <small class="text-[16px] font-semibold">PUSD</small>
                </div>

                <div class="text-[13px] font-semibold text-fg-muted text-center mt-[8px]">
                    {{pusdNote}}
                </div>

                <!-- Asset list -->
                <div v-for="asset of wallet.assets" :key="asset.symbol"
                    class="mt-[14px] flex items-center justify-between text-[14px] font-semibold">
                    <span class="text-fg">{{asset.symbol}} <small class="text-fg-muted font-medium">{{asset.label}}</small></span>
                    <span :class="asset.status === 'active' ? 'text-fg-muted' : 'text-warning-text'">
                        {{asset.status === 'active' ? 'available' : asset.status}}
                    </span>
                </div>
            </div>

            <!-- ==================== NITO VAULT (shielded cash-tokens) ==================== -->
            <div v-else-if="wallet.id === 'nito-vault'">
                <div class="text-[15px] font-semibold text-warning-text text-center">
                    Coming soon
                </div>

                <div class="text-[16px] font-semibold text-fg text-center mt-[24px]">
                    Shielded cash-tokens
                </div>

                <p class="text-[13px] leading-[20px] text-fg-muted text-center mt-[12px]">
                    Nito Cash shields ONE asset (PUSD) for the PoC. Nito Vault generalizes the
                    same note + nullifier + Groth16 design to ANY CashToken — the circuit
                    carries the asset category as a witness and the covenant holds multiple
                    categories. See the Nito Vault design doc.
                </p>
            </div>

            <!-- ==================== NAKED VAULT (transparent holdings) ==================== -->
            <div v-else-if="wallet.id === 'naked-vault'">
                <div class="text-[16px] font-semibold text-fg text-center mt-[8px]">
                    Transparent holdings
                </div>

                <div class="text-[32px] font-semibold text-fg text-center mt-[8px]">
                    {{bchDisplay}} <small class="text-[16px] font-semibold">BCH</small>
                </div>

                <!-- Asset list -->
                <div v-for="asset of wallet.assets" :key="asset.symbol"
                    class="mt-[14px] flex items-center justify-between text-[14px] font-semibold">
                    <span class="text-fg">{{asset.symbol}} <small class="text-fg-muted font-medium">{{asset.label}}</small></span>
                    <span :class="asset.status === 'active' ? 'text-fg-muted' : 'text-warning-text'">
                        {{asset.status === 'active' ? 'available' : asset.status}}
                    </span>
                </div>
            </div>

        </div>

        <!-- Per-wallet actions. -->
        <Footer v-if="wallet.id === 'naked-vault'">
            <Button @click.native="loadReceive" label="Receive" double />
            <Button @click.native="loadSend" label="Send" double />
        </Footer>

    </Modal>
</template>

<script>
/* Initialize vuex. */
import { mapGetters, mapState } from 'vuex'

/* Import components. */
import { Button, Footer, Modal } from '@/components'

/* Import the wallet registry. */
import { getWallet } from '@/lib/wallets'

/* Import the network CashToken registry. */
import { getTokenCategory } from '@/lib/bch/networks'

/* Import the shielded-pool registry + the pool key material (the same
   domain-separated key the scan + action flows use). */
import { getPools, getProverPool } from '@/lib/pool/registry.js'
import { getCluster } from '@/lib/bch/provider'
import { deriveSpendKey } from '@/lib/pool/notes'
import { deriveDeliveryPoint } from '@/lib/pool/carrier'
import { encodeReceiveCode, decodeReceiveCode } from '@/lib/pool/receive-code'
import { bytesToHex, hexToBytes } from '@/lib/bch/crypto'
import { formatPusd } from '@/lib/pusd'

/* NOTE (the owner's ruling, 2026-12-14): the Solana surface — the Naked
   Vault's derived SOL account + its mainnet-RPC balance fetch — was REMOVED
   (no Solana support at this time; the audit's A8 catalog item resolved
   KILL). The lib (src/lib/solana.js) is deleted with it. */

export default {
    components: {
        Button,
        Footer,
        Modal,
    },
    data: () => {
        return {
            bchBalance: null,
            pusdBalanceRaw: null,
            /* The MULTI6 panel (the fee-from-pool generation): the class
               picker + its form state. NO fee input, NO lock, NO blanks. */
            /* The ADVANCED disclosure (forum 2796/6): the five-class flow
               surface is collapsed by default. */
            advancedPool: false,
            multi6Class: 'DS',
            multi6Classes: [
                { id: 'DS', label: 'Deposit · new asset' },
                { id: 'DE', label: 'Deposit · existing' },
                { id: 'T', label: 'Add BCH' },
                { id: 'E', label: 'Transfer' },
                { id: 'U', label: 'Unshield' },
            ],
            multi6ClassDescriptions: {
                DS: 'Deposit — spend an EXACTLY-sized token UTXO from your wallet into the pool; the pool spawns the asset\u2019s holdings leg and splits you two shielded notes.',
                DE: 'Deposit into the pool\u2019s EXISTING holdings leg (the asset is already live in the pool).',
                T: 'Top up your in-pool BCH (the fee + carve reserve) from a plain wallet UTXO.',
                E: 'Transfer shielded tokens to another Nito Cash wallet (or yourself) — the 60,000-sat fee is carved from your in-pool BCH inside the proof.',
                U: 'Unshield — withdraw tokens back to your transparent address; the payout is public, the carve comes from your in-pool BCH.',
            },
            multi6Amount: '',
            multi6TransferTo: '',
            multi6Busy: false,
            multi6Error: null,
            multi6Result: null,
            multi6Stage: null,
            deliveryPointHex: '',
            deliveryPointCopied: false,
            /* The manual incoming-note check (the receive-side UX): the
               passive scan runs on mount + route-arrival, but a wallet SITTING
               on the panel never re-scans — the recipient would watch a stale
               balance after a transfer lands. */
            scanBusy: false,
            scanReport: null,
        }
    },
    computed: {
        ...mapGetters('pool', [
            'getNotes',
            'getNoteCount',
            'getLeaves',
            'getShieldedBalance',
        ]),

        ...mapGetters('wallets', [
            'getBalance',
            'getTokenBalance',
            'getAddresses',
        ]),

        ...mapGetters('profile', [
            'getMasterSeed',
            'getNetwork',
        ]),

        ...mapState({
            /* Offline (module) — the persisted WALLET-VIEW balance snapshot
               (the offline display; written after every live fetch). */
            lastKnownWalletBalances: (state) => state.offline.wbal,
        }),

        /* The active wallet, from the `/wallets/:walletId` route param. */
        wallet() {
            return getWallet(this.$route.params.walletId)
        },

        /* The shielded balance, formatted in PUSD display units (or a
           placeholder while locked). The store holds RAW base units;
           formatPusd applies the 2-decimal PUSD scale. */
        shieldedBalance() {
            const b = this.getShieldedBalance
            return b === null ? '—' : formatPusd(b)
        },

        /* The transparent PUSD balance, formatted in PUSD display units. */
        pusdBalance() {
            return this.pusdBalanceRaw === null ? '\u2014' : formatPusd(this.pusdBalanceRaw)
        },

        /* The Naked Vault BCH display: EXACT BCH with at least 4 decimals,
           up to 8 (sats-derived values are exact within 8 decimals). The
           old display showed getFormattedValue's `value` — a bits/mBCH
           number — under a "BCH" label (wrong units AND truncated to 1
           decimal). `bchBalance` now holds RAW SATOSHIS. */
        bchDisplay() {
            if (this.bchBalance === null) {
                return '—'
            }

            const s = (this.bchBalance / 100000000).toFixed(8)

            /* Trim trailing zeros but never below 4 decimals. */
            let t = s
            while (t.endsWith('0') && (t.length - t.indexOf('.') - 1) > 4) {
                t = t.slice(0, -1)
            }
            return t
        },

        /* A short note under the PUSD balance. */
        pusdNote() {
            return getTokenCategory(this.getNetwork, 'PUSD')
                ? 'ParyonUSD \u00b7 2 decimals'
                : `PUSD not tracked on ${this.getNetwork}`
        },

        /* The registry's wallet-prover-compatible pool for the ACTIVE
           network (null → the action flows stay disabled; registry.js —
           both deployed pools are flagged false today). */
        proverPool() {
            return getProverPool(this.getNetwork)
        },

        /* ── THE MULTI6 PANEL (the fee-from-pool generation) ── */

        /* Every multi6 pool on the active network (chipnet: the acceptance
           target; mainnet: read-only until its own acceptance). */
        /* The shielded receiving address — the delivery point encoded as a
           network-tagged bech32m code (v1, shielded-only). HEX IS TERMINATED:
           the raw 64-hex form is no longer displayed anywhere. */
        deliveryPointCode() {
            if (!this.deliveryPointHex) return ''

            try {
                return encodeReceiveCode(hexToBytes(this.deliveryPointHex), this.getNetwork)
            } catch (err) {
                console.error('receive-code encode failed:', err) // eslint-disable-line no-console
                return ''
            }
        },

        multi6Pools() {
            return getPools(this.getNetwork).filter((pool) => pool.variant === 'bls12381-multi6')
        },

        /* The multi6 pool shown (one per network today — no selector). */
        multi6Pool() {
            return this.multi6Pools[0] || null
        },

        /* The wallet's live multi6 notes (catHi/catLo-bearing, unspent —
           the runtime mirror rehydrated from `sealed`). */
        multi6Notes() {
            return (this.$store.state.pool.notes || []).filter((n) => n.catHi !== undefined && n.catLo !== undefined && !n.spent)
        },

        /* In-pool BCH — the FIRST-CLASS number of this generation (the
           sentinel notes: category limbs zero, value in sats). */
        multi6Bch() {
            return this.multi6Notes
                .filter((n) => BigInt(n.catHi) === 0n && BigInt(n.catLo) === 0n)
                .reduce((sum, n) => sum + BigInt(n.value), 0n)
                .toString()
        },

        /* The per-category in-pool token balances (category in DISPLAY hex
           order — the wire landmine: the limbs ARE the display halves). */
        multi6TokenBalances() {
            const byCategory = new Map()

            for (const n of this.multi6Notes) {
                const hi = BigInt(n.catHi)
                const lo = BigInt(n.catLo)

                if (hi === 0n && lo === 0n) continue /* the BCH sentinel */

                const category = (hi.toString(16).padStart(32, '0') + lo.toString(16).padStart(32, '0'))
                byCategory.set(category, (byCategory.get(category) || 0n) + BigInt(n.value))
            }

            return [...byCategory.entries()].map(([category, amount]) => ({
                category, amount: amount.toString(), label: `${category.slice(0, 8)}\u2026`,
            }))
        },

        /* The deposit asset's short label (DISPLAY hex, from the registry). */
        multi6DepLabel() {
            const dep = this.multi6Pool?.depCategory || ''

            return dep ? `${dep.slice(0, 8)}\u2026` : 'not set'
        },

        /* The multi6 submit label (busy state included). */
        multi6SubmitLabel() {
            return this.multi6Busy ? `Working \u2014 ${this.multi6Stage || 'proving takes ~20s\u2026'}` : `Run ${this.multi6Class}`
        },

    },
    methods: {
        /* Submit the multi6 flow — local PRE-validation only; every runtime
           failure surfaces through the store's displayError toasts (the
           sendCrypto pattern). The amounts are RAW units: this generation
           is category-agnostic (NOT the PUSD 2-decimal conversion — that
           edge belongs to the stablecoin pools). */
        async submitMulti6() {
            if (!this.multi6Pool || this.multi6Busy) return

            /* The amount is a RAW whole number (category-agnostic units —
               BigInt parses, the isNaN-style guard). */
            let parsed = null

            try {
                parsed = BigInt(String(this.multi6Amount || '').trim())
            } catch { /* handled below */ }

            if (parsed === null || parsed <= 0n) {
                this.multi6Error = this.multi6Class === 'T'
                    ? 'Enter the BCH sats to add (a whole number).'
                    : 'Enter the raw token amount (a whole number).'

                return
            }

            /* The E-class recipient: ONLY the checksummed shielded receiving
               address (bech32m — lib/pool/receive-code.js). HEX IS TERMINATED
               (owner's order 2026-12-15): raw 64-hex strings are rejected
               here, and the decode enforces the NETWORK TAG — a hushtest1…
               code pasted on mainnet (or the reverse) fails with a
               named-network error instead of a silent wrong-chain send. */
            let recipientDpHex = null
            if (this.multi6Class === 'E') {
                try {
                    const decoded = decodeReceiveCode(String(this.multi6TransferTo || ''))

                    if (decoded.network !== this.getNetwork) {
                        this.multi6Error = `That is a ${decoded.network} shielded receiving address — you are on ${this.getNetwork}.`

                        return
                    }

                    recipientDpHex = bytesToHex(decoded.deliveryPoint)
                } catch (err) {
                    this.multi6Error = 'Enter the recipient\u2019s shielded receiving address (a hush1\u2026 code).'

                    return
                }
            }

            /* The registry gate — the local validation above is user
               feedback; only the DISPATCH is gated on the acceptance flag. */
            if (this.multi6Pool.walletProverCompatible !== true) return

            this.multi6Error = null
            this.multi6Busy = true
            this.multi6Result = null
            this.multi6Stage = null

            try {
                const result = await this.$store.dispatch('pool/submitMulti6Action', {
                    classId: this.multi6Class,
                    /* T's input is BCH; every other class's is token units. */
                    amount: this.multi6Class === 'T' ? 0n : parsed,
                    bchAmount: this.multi6Class === 'T' ? parsed : 0n,
                    recipientDeliveryPoint: this.multi6Class === 'E' ? recipientDpHex : undefined,
                    depCategoryHex: this.multi6Pool.depCategory,
                    onStage: (name, extra) => {
                        this.multi6Stage = extra && extra.actionTxid
                            ? `${name} \u2014 ${String(extra.actionTxid).slice(0, 16)}\u2026`
                            : name
                    },
                    poolId: this.multi6Pool.id,
                })

                this.multi6Result = result.actionTxid
            } catch (err) {
                /* The store displayed the error; keep the panel ready for a retry. */
                console.error('Multi6 action failed:', err) // eslint-disable-line no-console
            } finally {
                this.multi6Busy = false
            }
        },

        /* The manual incoming-note check (the receive-side UX): re-runs the
           SAME passive scan the mount runs — the chain walk + the mailbox
           fetch — so a recipient sitting on the panel sees a landed transfer
           without navigating away + back. The store surfaces any error; the
           report line is the success feedback. */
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

        /* Copy the shielded receiving address (the SeedVault copy idiom). */
        copyDeliveryPoint() {
            if (!this.deliveryPointCode) return

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(this.deliveryPointCode).catch(() => {})
            }

            this.deliveryPointCopied = true

            setTimeout(() => { this.deliveryPointCopied = false }, 2000)
        },

        /* Shorten a field element for display. */
        /* Format a note value (RAW base units) in PUSD display units. */
        fmtPusd(v) {
            return formatPusd(v)
        },

        shorten(field) {
            const s = String(field)
            return s.length > 14 ? `${s.slice(0, 6)}…${s.slice(-6)}` : s
        },

        /* Load the (existing) Receive screen. */
        loadReceive() {
            this.$router.push('/receive')
        },

        /* Load the (existing) Send screen. */
        loadSend() {
            this.$router.push('/send')
        },

    },
    watch: {
        /* B3 — THE WALLET-PARAM watcher: navigating naked-cash → nito-cash
           (or any other wallet → nito-cash) is the SAME route record
           (`/wallets/:walletId?`), so Vue Router REUSES this component
           instance and created() NEVER RERUNS — the passive receive scan
           would silently never run for the arriving wallet (measured: the
           acceptance harness's whole re-mount loop dispatched ZERO scans).
           Landing ON nito-cash re-runs the scan; the single-flight map
           dedupes a mid-scan arrival. */
        '$route.params.walletId': {
            handler(now) {
                if (this.wallet && this.wallet.id === 'nito-cash' && this.getMasterSeed && now === 'nito-cash') {
                    this.$store.dispatch('pool/scanPool', { poolId: undefined }).catch((err) => {
                        console.error('Passive pool scan failed:', err) // eslint-disable-line no-console
                    })
                }
            },
        },
    },
    created: async function () {

        /* NOTE: each fetch below is guarded INDEPENDENTLY — one failing
           call (e.g. a flaky CoinGecko/Solana RPC) must not skip or zero
           the OTHER balances (a thrown getBalance previously left BOTH
           the BCH and PUSD displays at their zero/init values). */

        /* THE OFFLINE DISPLAY (2026-12-17, the owner's extension): paint
           the PERSISTED last-known figures FIRST — instantly, before any
           network wait — then refresh from the network below, where live
           figures overwrite whatever was painted. Only the ACTIVE
           network's snapshot matches (mainnet and chipnet figures never
           mix). */
        const snapshot = (this.lastKnownWalletBalances && this.lastKnownWalletBalances.net === this.getNetwork)
            ? this.lastKnownWalletBalances
            : null

        if (snapshot) {
            this.bchBalance = (snapshot.bchSatoshis !== null && snapshot.bchSatoshis !== undefined)
                ? snapshot.bchSatoshis
                : null
            this.pusdBalanceRaw = (snapshot.pusdRaw !== null && snapshot.pusdRaw !== undefined)
                ? snapshot.pusdRaw
                : null
        }

        /* Retrieve the current BCH balance (for Naked Vault) — RAW satoshis
           (the display formats them exactly; see bchDisplay). NOTE: a
           null return is the PRE-SETUP state (no accounts), not a failure;
           a THROW is the offline/unreachable signal (the snapshot figure
           painted above then stays in place). */
        let balance = null
        let bchFailed = false

        try {
            balance = await this.getBalance('BCH', 'USD')
            this.bchBalance = balance ? balance.satoshis : null
        } catch (err) {
            console.error('BCH balance fetch failed:', err) // eslint-disable-line no-console
            bchFailed = true
        }

        /* Retrieve the transparent PUSD (CashToken) balance (for Naked Cash),
           if the active network tracks a PUSD category. getTokenBalance
           returns NULL on error (its own catch renders an em-dash rather
           than a misleading 0) — on failure (a throw OR that null) the
           snapshot figure painted above STAYS (served from its persisted
           decimal STRING — formatPusd parses it). */
        let pusdFailed = false

        const category = getTokenCategory(this.getNetwork, 'PUSD')
        if (category) {
            /* The per-field snapshot fallback (null when none exists). */
            const fallbackPusd = (snapshot && snapshot.pusdRaw !== null && snapshot.pusdRaw !== undefined)
                ? snapshot.pusdRaw
                : null

            try {
                const pusd = await this.getTokenBalance('BCH', category)

                if (pusd === null || pusd === undefined) {
                    pusdFailed = true
                    this.pusdBalanceRaw = fallbackPusd
                } else {
                    this.pusdBalanceRaw = pusd
                }
            } catch (err) {
                console.error('PUSD balance fetch failed:', err) // eslint-disable-line no-console
                pusdFailed = true
                this.pusdBalanceRaw = fallbackPusd
            }
        }

        /* STALE DISPLAY FLAG (the OfflineBanner's source — the same global
           flag the Dashboard sets): TRUE when a live fetch failed and
           the persisted snapshot is serving. A fully-live mount clears
           it (created() re-runs on every route mount). */
        this.$store.commit('offline/setStale', bchFailed || pusdFailed)

        /* Persist the WALLET-VIEW snapshot — only on a live BCH fetch (a
           null return is the pre-setup state; snapshotting it would
           overwrite good figures). The PUSD field carries the figure
           currently displayed (the live BigInt as its string, or the
           restored snapshot string), so a partial-offline mount never
           loses the last good figure. */
        if (balance) {
            this.$store.commit('offline/setWalletBalances', {
                net: this.getNetwork,
                bchSatoshis: this.bchBalance,
                pusdRaw: (this.pusdBalanceRaw !== null && this.pusdBalanceRaw !== undefined)
                    ? String(this.pusdBalanceRaw)
                    : null,
                at: Date.now(),
            })
        }


        /* Derive the pool DELIVERY POINT (the shielded payment address —
           lib/pool/carrier.js) from the SAME domain-separated pool key the
           scan + action flows use. Guarded independently like every other
           created() fetch. */
        if (this.getMasterSeed) {
            try {
                const spendKey = deriveSpendKey(hexToBytes(this.getMasterSeed))

                this.deliveryPointHex = bytesToHex(await deriveDeliveryPoint(spendKey))
            } catch (err) {
                console.error('Delivery point derivation failed:', err) // eslint-disable-line no-console
                this.deliveryPointHex = ''
            }
        }

        /* B3 — the passive receive leg: on the SHIELDED wallet, run a pool
           scan on mount — for the network's DEFAULT pool (since the
           envelope registry flip this IS the live multi6 pool). The scan
           replays the pool's chain and trial-decrypts every envelope packet
           against this wallet's delivery point (delivery + recovery ride
           the SAME action tx — the breceive acceptance) — the recipient
           sees an incoming transfer the moment they open their wallet.
           Guarded fire-and-forget: a scan failure never blocks the view
           (the single-flight scanPool reuses any in-flight promise). */
        if (this.wallet.id === 'nito-cash' && this.getMasterSeed) {
            this.$store.dispatch('pool/scanPool', { poolId: this.multi6Pool ? this.multi6Pool.id : undefined }).catch((err) => {
                console.error('Passive pool scan failed:', err) // eslint-disable-line no-console
            })
        }
    },
}
</script>
