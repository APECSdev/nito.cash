<template>
    <Modal :label="wallet.name" :help="true">

        <!-- 2x2 wallet switcher: rows = Cash / Vault, cols = Nito / Naked. -->
        <div class="mx-[20px] mt-[12px] grid grid-cols-2 gap-[8px]">
            <button
                v-for="w of wallets"
                :key="w.id"
                @click="switchWallet(w.id)"
                class="rounded-[8px] px-[6px] py-[8px] text-[14px] font-semibold leading-[20px] border"
                :class="w.id === wallet.id
                    ? 'bg-primary text-primary-fg border-transparent'
                    : 'bg-box-bg text-fg-muted border-input-border'"
            >
                {{w.name}}
                <div class="text-[12px] font-medium leading-[13px]" :class="w.id === wallet.id ? 'text-primary-fg/90' : 'text-fg-muted'">
                    {{w.privacy === 'nito' ? 'shielded' : 'transparent'}} · {{w.kind}}
                </div>
            </button>
        </div>

        <div class="flex-1 pt-[24px] px-[20px] pb-0">

            <!-- ==================== NITO CASH (shielded stablecoins) ==================== -->
            <div v-if="wallet.id === 'nito-cash'">
                <!-- Chipnet-only banner (the view also runs on MAINNET, where
                     real BCH is held — the banner must NOT render there). -->
                <div v-if="getNetwork === 'chipnet'" class="text-[15px] font-semibold text-warning-text text-center">
                    Chipnet development preview — no real value
                </div>

                <div class="text-[16px] font-semibold text-fg text-center mt-[24px]">
                    Shielded balance
                </div>

                <div class="text-[32px] font-semibold text-fg text-center mt-[8px]">
                    {{shieldedBalance}} <small class="text-[16px] font-semibold">PUSD</small>
                </div>

                <div class="text-[13px] font-semibold text-fg-muted text-center mt-[8px]">
                    {{getNoteCount}} note(s) · {{getLeaves.length}} tree leaf(s)
                </div>

                <!-- Note list -->
                <div v-for="note of getNotes" :key="note.nf"
                    class="mt-[12px] text-[13px] font-semibold text-fg-muted">
                    <span v-if="note.spent">(spent) </span>
                    {{fmtPusd(note.value)}} PUSD · cm {{shorten(note.cm)}}
                </div>

                <!-- Your shielded payment address — the DELIVERY POINT the
                     receive-side note detection decrypts against (lib/pool/
                     carrier.js). Share it out-of-band; the PoC has no
                     on-chain registry yet. -->
                <div class="mt-[16px]">
                    <div class="text-[12px] font-semibold text-fg-muted">
                        Your Nito Cash address (delivery point)
                    </div>
                    <div class="flex items-center justify-between gap-[8px] mt-[4px]">
                        <div class="text-[12px] font-medium text-fg-muted break-all px-[8px]">
                            {{deliveryPointHex || '—'}}
                        </div>
                        <Button v-if="deliveryPointHex" @click.native="copyDeliveryPoint"
                            :label="deliveryPointCopied ? 'Copied \u2713' : 'Copy'" />
                    </div>
                    <!-- What this string IS (first-time visitors have no
                         idea what a "delivery point" is — make the send/`receive
                         roles explicit). -->
                    <div class="mt-[6px] text-[11px] font-medium text-fg-muted leading-[16px]">
                        This is your SHIELDED payment address — share it with the sender to receive
                        private PUSD. It is NOT your BCH address (use Receive for that).
                    </div>
                    <!-- The manual incoming check: re-runs the passive scan (the
                         chain walk + the mailbox fetch) on demand — the
                         recipient does not need to navigate away + back to
                         see a transfer land. -->
                    <div v-if="role2Pool" class="mt-[8px]">
                        <Button :label="scanBusy ? 'Checking…' : 'Check for incoming PUSD'"
                            :disabled="scanBusy || actionBusy"
                            @click.native="checkIncoming" />
                        <div v-if="scanReport" class="mt-[6px] text-[11px] font-medium text-fg-muted">
                            {{scanReport}}
                        </div>
                    </div>
                </div>

                <!-- Role-2 tagged pools: the SELECTOR, the selected pool's blank
                     inventory, vending machine, and the proving-asset gate. -->
                <div v-if="role2Pool" class="mt-[16px] p-[14px] rounded-[8px] bg-box-bg">
                    <div v-if="role2Pools.length > 1" class="flex flex-wrap gap-[6px]">
                        <button v-for="pool in role2Pools" :key="pool.id" type="button"
                            class="px-[10px] py-[4px] rounded-[6px] text-[11px] font-semibold border transition-colors"
                            :class="pool.id === role2PoolId ? 'border-primary bg-list-bg text-fg' : 'border-input-border text-fg-muted'"
                            @click="role2PoolId = pool.id">
                            {{poolBadge(pool)}}
                        </button>
                    </div>
                    <div class="text-[13px] font-semibold text-fg" :class="{'mt-[10px]': role2Pools.length > 1}">
                        {{role2Pool.name}}
                    </div>
                    <!-- The registry stageLabel renders VERBATIM (the Preview v0
                         convention — the functional status never shows raw). -->
                    <div v-if="role2Pool.stageLabel" class="mt-[2px] text-[11px] font-semibold uppercase tracking-wide text-primary">
                        {{role2Pool.stageLabel}}
                    </div>
                    <!-- The BN254 insecure-curve label (the EF 2026-12-06
                         security notice — the labeling pass): every live
                         BN254 pool carries the demo-grade marker pending the
                         BLS12-381 migration. -->
                    <div v-if="role2Pool.securityNote" class="mt-[4px] text-[11px] font-medium text-warning-text">
                        {{role2Pool.securityNote}}
                    </div>
                    <div class="mt-[6px] flex items-center justify-between text-[12px] font-semibold text-fg-muted">
                        <span>Blanks held</span>
                        <span class="text-fg">{{poolBlankInfo ? poolBlankInfo.blanks : '—'}}</span>
                    </div>
                    <div class="mt-[4px] flex items-center justify-between text-[12px] font-semibold text-fg-muted">
                        <span>Actions remaining</span>
                        <span class="text-fg">{{poolBlankInfo ? poolBlankInfo.actions : '—'}}</span>
                    </div>
                    <div v-if="role2Pool.vending" class="mt-[4px] flex items-center justify-between text-[12px] font-semibold text-fg-muted">
                        <span>Vending price</span>
                        <span class="text-fg">{{role2Pool.vending.priceSats}} sats / blank</span>
                    </div>
                    <div v-if="role2Pool.vending" class="mt-[4px] text-[11px] font-medium text-fg-muted break-all">
                        Machine {{role2Pool.vending.lockingBytecode}}
                    </div>
                    <!-- G5 — the permissionless blank BUY (the visitor path:
                         receive BCH → buy blanks → shield). One button buys a
                         full lock's worth (blanksPerLock) from the live
                         machine; the covenant delivers each blank to THIS
                         wallet's own locking, no operator signature. -->
                    <Button
                        v-if="role2Pool.vending"
                        class="mt-[10px]"
                        :label="buyBusy
                            ? 'Buying…'
                            : `Buy ${role2Pool.blanksPerLock || 2} blanks — ${(role2Pool.vending.priceSats || 0) * (role2Pool.blanksPerLock || 2)} sats + fee`"
                        :disabled="buyBusy || actionBusy"
                        @click.native="buyBlanksFromMachine"
                    />
                    <p v-if="!role2Pool.walletProverCompatible" class="mt-[8px] text-[12px] font-semibold text-warning-text leading-[18px]">
                        {{role2Pool.stageLabel || 'This pool'}} — the proving assets are released +
                        mirrored (prover.nito.cash); the flows open after the web-platform
                        acceptance (SHIELD → TRANSFER → UNSHIELD) runs against the live pool —
                        the funding ask is outstanding.
                    </p>
                </div>

                <!-- Action flow (blocker #4): scan → witness → prove → verify
                     → build → broadcast, against a wallet-prover-compatible
                     pool (registry.js getProverPool). -->
                <div v-if="activeAction" class="mt-[24px] p-[14px] rounded-[8px] bg-box-bg">
                    <div class="text-[15px] font-semibold text-fg">
                        {{activeAction}}
                    </div>

                    <p class="text-[13px] leading-[20px] text-fg-muted mt-[8px]">
                        {{actionDescription}}
                    </p>

                    <!-- The SHIELD flow's balance context: what the user can
                         shield RIGHT NOW (the transparent/Naked-Cash balance).
                         First users need the number before the input. -->
                    <p v-if="activeAction === 'Shield'" class="mt-[8px] text-[12px] font-semibold text-fg-muted">
                        Available to shield:
                        <span class="text-fg">{{pusdBalance}} PUSD</span>
                        <span class="text-fg-muted font-medium">(your transparent balance)</span>
                    </p>
                    <!-- The first-time visitor's "where do I even get PUSD?"
                         — CashTokens arrive at the regular BCH address. -->
                    <p v-if="activeAction === 'Shield' && !pusdBalanceRaw" class="mt-[4px] text-[11px] font-medium text-fg-muted leading-[16px]">
                        No PUSD yet? ParyonUSD (PUSD) is a Bitcoin Cash CashToken — have it sent to
                        your regular BCH address (Receive screen) and it will show up here.
                    </p>

                    <label class="block mt-[12px] text-[12px] font-semibold text-fg-muted">
                        Amount (PUSD)
                    </label>
                    <input v-model="actionAmount" type="text" inputmode="decimal"
                        :disabled="actionBusy"
                        placeholder="e.g. 1.00"
                        class="mt-[4px] w-full rounded-[8px] border border-input-border bg-input-bg px-[10px] py-[8px] text-[14px] font-semibold text-fg" />

                    <template v-if="activeAction === 'Transfer'">
                        <label class="block mt-[12px] text-[12px] font-semibold text-fg-muted">
                            Recipient Nito Cash address (their delivery point)
                        </label>
                        <input v-model="transferTo" type="text" spellcheck="false"
                            :disabled="actionBusy"
                            placeholder="64 hex characters"
                            class="mt-[4px] w-full rounded-[8px] border border-input-border bg-input-bg px-[10px] py-[8px] text-[12px] font-semibold text-fg break-all" />
                    </template>

                    <p v-if="actionError" class="mt-[10px] text-[12px] font-semibold text-warning-text">
                        {{actionError}}
                    </p>

                    <div class="mt-[12px]">
                        <Button v-if="role2Pool && role2Pool.walletProverCompatible" :label="submitButtonLabel" :disabled="actionBusy" @click.native="submitAction" />
                        <p v-else class="text-[12px] font-semibold text-warning-text leading-[18px]">
                            Awaiting the role-2 web-platform acceptance — the pool is byte-exact at the witness level, but the registry flag flips only after the browser SHIELD → TRANSFER → UNSHIELD run.
                        </p>
                    </div>

                    <div v-if="actionResult" class="mt-[10px] text-[12px] font-semibold text-fg-muted break-all">
                        Broadcast — txid {{actionResult}}
                    </div>
                </div>
            </div>

            <!-- ==================== THE MULTI6 POOL (the fee-from-pool generation) ==================== -->
            <!-- A DIFFERENT GENERATION from the role-2 pools above: in-pool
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
                        Recipient Nito Cash address (their delivery point)
                    </label>
                    <input v-model="multi6TransferTo" type="text" spellcheck="false"
                        :disabled="multi6Busy"
                        placeholder="64 hex characters"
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

                <!-- SOL balance (derived from the same seed; send lands next) -->
                <div v-if="solAddress" class="text-[24px] font-semibold text-fg text-center mt-[10px]">
                    {{solBalance === null ? '\u2014' : solBalance}} <small class="text-[14px] font-semibold">SOL</small>
                </div>

                <div v-if="solAddress" class="text-[12px] font-medium text-fg-muted text-center mt-[6px] break-all px-[8px]">
                    {{solAddress}}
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
        <!-- ONE product verb everywhere: SHIELD is what first users look for.
             The v3 pools dispatch the technical 'deposit' action under the
             hood (the empty-genesis onboarding); the label stays 'Shield'. -->
        <Footer v-if="wallet.id === 'nito-cash'">
            <Button @click.native="toggleAction('Shield')" label="Shield" />
            <Button @click.native="toggleAction('Transfer')" label="Transfer" />
            <Button @click.native="toggleAction('Unshield')" label="Unshield" />
        </Footer>

        <Footer v-else-if="wallet.id === 'naked-vault'">
            <Button @click.native="loadReceive" label="Receive" double />
            <Button @click.native="loadSend" label="Send" double />
        </Footer>

    </Modal>
</template>

<script>
/* Initialize vuex. */
import { mapGetters } from 'vuex'

/* Import components. */
import { Button, Footer, Modal } from '@/components'

/* Import the wallet registry. */
import { WALLETS, getWallet } from '@/lib/wallets'

/* Import the network CashToken registry. */
import { getTokenCategory } from '@/lib/bch/networks'

/* Import the shielded-pool registry + the pool key material (the same
   domain-separated key the scan + action flows use). */
import { getPools, getProverPool } from '@/lib/pool/registry.js'
import { blankSummary } from '@/lib/pool/blanks'
import { getCluster } from '@/lib/bch/provider'
import { deriveSpendKey } from '@/lib/pool/notes'
import { deriveDeliveryPoint } from '@/lib/pool/carrier'
import { bytesToHex, hexToBytes } from '@/lib/bch/crypto'
import { formatPusd, parsePusd } from '@/lib/pusd'

/* Import Solana account derivation + balance. */
import { solanaAccountFromEntropy, fetchSolBalance } from '@/lib/solana'

export default {
    components: {
        Button,
        Footer,
        Modal,
    },
    data: () => {
        return {
            wallets: WALLETS,
            activeAction: null,
            bchBalance: null,
            pusdBalanceRaw: null,
            solAddress: '',
            solBalance: null,
            /* Shielded action flow state (blocker #4). */
            actionAmount: '',
            transferTo: '',
            /* The MULTI6 panel (the fee-from-pool generation): the class
               picker + its form state. NO fee input, NO lock, NO blanks. */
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
            actionBusy: false,
            actionError: null,
            actionResult: null,
            deliveryPointHex: '',
            deliveryPointCopied: false,
            poolBlankInfo: null,
            buyBusy: false,
            /* The manual incoming-note check (the receive-side UX): the
               passive scan runs on mount + route-arrival, but a wallet SITTING
               on the panel never re-scans — the recipient would watch a stale
               balance after a transfer lands. */
            scanBusy: false,
            scanReport: null,
            /* The selected role-2 pool id (the pool selector). Initialized
               in created() to the wallet-prover-compatible pool when one
               exists (the accepted 2-out today), else the newest role-2
               entry — the 3-out acceptance selects the 3-out pool here. */
            role2PoolId: null,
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

        /* Every role-2 tagged pool on the active network (the pool
           selector's options — the 2-out accepted pool and the 3-out v3
           notes-management demo): tagged by its shape, or by the role-2 id
           family for entries predating the shape field. */
        role2Pools() {
            return getPools(this.getNetwork).filter((pool) => (pool.shape || '').startsWith('role2') || (pool.id || '').startsWith('chipnet-pusd-role2'))
        },

        /* The SELECTED role-2 pool — drives the blank inventory, the vending
           display, the scan target and the submitted action's poolId. */
        role2Pool() {
            return this.role2Pools.find((pool) => pool.id === this.role2PoolId) || this.role2Pools[0] || null
        },

        /* The v3 (pool4) pools onboard through DEPOSIT — the empty-genesis
           phantom path (no imported notes): the FT-in button + label switch
           on the selected pool. */
        isV3Pool() {
            return !!(this.role2Pool && this.role2Pool.variant === 'v3')
        },

        /* ── THE MULTI6 PANEL (the fee-from-pool generation) ── */

        /* Every multi6 pool on the active network (chipnet: the acceptance
           target; mainnet: read-only until its own acceptance). */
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

        /* The active action's submit-button label (busy state included). */
        submitButtonLabel() {
            return this.actionBusy
                ? 'Working — proving takes ~20s…'
                : `${this.activeAction} PUSD`
        },

        /* A one-line description of the active shield/transfer/unshield flow. */
        actionDescription() {
            switch (this.activeAction) {
            case 'Shield':
                /* The v3 pools onboard through the on-chain deposit path (the
                   empty-genesis tree) — the copy explains the first shield. */
                return this.isV3Pool
                    ? 'Shield your PUSD into the private pool — your first shield creates your private notes (this pool starts fresh). The shielded amount is visible on-chain; from then on your balance and transfers are private.'
                    : 'Move PUSD from Naked Cash into the shielded pool. The deposit amount is visible on-chain; from then on your balance and transfers are private.'
            case 'Transfer':
                return 'Send PUSD privately to another Nito Cash address. Sender, receiver and amount are all hidden.'
            case 'Unshield':
                return 'Withdraw PUSD back to Naked Cash. The withdrawal amount is visible on-chain.'
            default:
                return ''
            }
        },
    },
    methods: {
        /* Switch the active wallet (route param drives the view). */
        switchWallet(id) {
            this.activeAction = null
            this.$router.replace(`/wallets/${id}`)
        },

        /* Toggle a shield / transfer / unshield flow (transient state reset). */
        toggleAction(action) {
            this.activeAction = this.activeAction === action ? null : action
            this.actionError = null
            this.actionResult = null
        },

        /* The pool-selector badge: the shape/curve label (the BLS migration
           pool badges its curve; the live BN254 pools carry the demo-grade
           marker — the insecure-curve labeling pass). */
        poolBadge(pool) {
            const shape = pool.variant === 'bls12381'
                ? 'BLS12-381'
                : pool.variant === 'v3'
                    ? 'v4'
                    : pool.outputs === 3 ? '3-out' : '2-out'

            return pool.curve === 'bn254' ? `${shape} · BN254` : shape
        },

        /* Submit the active flow (blocker #4) — local PRE-validation only;
           every runtime failure surfaces through the store's displayError
           toasts (the sendCrypto pattern). */
        async submitAction() {
            if (!this.role2Pool || this.role2Pool.walletProverCompatible !== true || this.actionBusy) return

            /* The user enters PUSD (2 decimals); the pool math wants RAW base
               units (1 PUSD = 100 base) — parsePusd is the ONLY conversion. */
            const amount = parsePusd(this.actionAmount)

            if (amount === null) {
                this.actionError = 'Enter an amount in PUSD (up to 2 decimals).'
                return
            }

            if (this.activeAction === 'Transfer' &&
                !/^[0-9a-fA-F]{64}$/.test(String(this.transferTo || '').trim().replace(/^0x/, ''))) {
                this.actionError = "Enter the recipient's 64-hex-character delivery point."
                return
            }

            this.actionError = null
            this.actionBusy = true
            this.actionResult = null

            try {
                const result = await this.$store.dispatch('pool/submitRole2Action', {
                    /* The v3 + v4h + BLS pools' FT-in plumbing is the DEPOSIT
                       action (the empty-genesis onboarding / the holdings
                       deposit / the BLS phantom-in-note shield — the store's
                       deposit branch covers the variants); the user sees
                       'Shield'. */
                    action: this.activeAction === 'Shield' && (this.isV3Pool || this.role2Pool?.variant === 'v4h' || this.role2Pool?.variant === 'bls12381')
                        ? 'deposit'
                        : this.activeAction.toLowerCase(),
                    amount,
                    recipientDeliveryPoint: this.activeAction === 'Transfer' ? this.transferTo : undefined,
                    poolId: this.role2Pool.id,
                })

                this.actionResult = result.actionTxid
            } catch (err) {
                /* The store displayed the error; keep the panel ready for a retry. */
                console.error('Pool action failed:', err) // eslint-disable-line no-console
            } finally {
                this.actionBusy = false
            }
        },

        /* Submit the multi6 flow — local PRE-validation only; every runtime
           failure surfaces through the store's displayError toasts (the
           submitAction pattern). The amounts are RAW units: this generation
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

            if (this.multi6Class === 'E' &&
                !/^[0-9a-fA-F]{64}$/.test(String(this.multi6TransferTo || '').trim().replace(/^0x/, ''))) {
                this.multi6Error = "Enter the recipient's 64-hex-character delivery point."

                return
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
                    recipientDeliveryPoint: this.multi6Class === 'E' ? this.multi6TransferTo.trim() : undefined,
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
            if (this.scanBusy || !this.role2Pool) return

            this.scanBusy = true
            this.scanReport = null

            try {
                const res = await this.$store.dispatch('pool/scanPool', { poolId: this.role2PoolId || undefined })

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

        /* Copy the delivery point (the SeedVault copy idiom). */
        copyDeliveryPoint() {
            if (!this.deliveryPointHex) return

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(this.deliveryPointHex).catch(() => {})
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

        /* Re-fetch the SELECTED pool's blank inventory (the pool selector
           and the mounted hook both call this — switching pools must reset
           and re-count against the new pool's category). */
        async refreshPoolBlankInfo() {
            if (!this.role2Pool || !this.getMasterSeed) {
                this.poolBlankInfo = null
                return
            }

            try {
                const addresses = (this.getAddresses('nito-cash') || []).map((a) => a.address)
                const cluster = await getCluster(this.getNetwork)
                const utxos = (await Promise.all(addresses.map((address) => cluster.getUtxosWithTokens(address)))).flat()
                this.poolBlankInfo = blankSummary(utxos, this.role2Pool.assetCategory)
            } catch (err) {
                console.error('Blank inventory fetch failed:', err) // eslint-disable-line no-console
                this.poolBlankInfo = null
            }
        },

        /* G5 — buy a lock's worth of blanks from the pool's vending machine
           (the store action builds + signs + broadcasts one covenant tx per
           blank; the blanks land at this wallet's own address). */
        async buyBlanksFromMachine() {
            if (!this.role2Pool || !this.role2Pool.vending || this.buyBusy) return

            this.buyBusy = true

            try {
                const result = await this.$store.dispatch('pool/buyBlanks', {
                    poolId: this.role2Pool.id,
                    count: this.role2Pool.blanksPerLock || 2,
                })

                this.$store.dispatch('displayNotification', `Bought ${result.bought} blank${result.bought === 1 ? '' : 's'} — they land at your wallet address with the next block.`, { root: true })
                await this.refreshPoolBlankInfo()
            } catch (err) {
                console.error('Blank buy failed:', err) // eslint-disable-line no-console
                this.$store.dispatch('displayError', err, { root: true })
            } finally {
                this.buyBusy = false
            }
        },
    },
    watch: {
        /* The pool selector: switching pools resets the transient action
           state, re-counts the blanks against the new pool's category, and
           re-runs the passive receive scan FOR THE NEW POOL (the notes +
           mailbox packets are pool-scoped — a scan of the wrong pool finds
           neither; the single-flight map dedupes a mount-time race). */
        role2PoolId() {
            this.activeAction = null
            this.actionError = null
            this.actionResult = null
            this.refreshPoolBlankInfo()
            if (this.wallet && this.wallet.id === 'nito-cash' && this.getMasterSeed && this.role2PoolId) {
                this.$store.dispatch('pool/scanPool', { poolId: this.role2PoolId }).catch((err) => {
                    console.error('Passive pool scan failed:', err) // eslint-disable-line no-console
                })
            }
        },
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
                    this.refreshPoolBlankInfo()
                    this.$store.dispatch('pool/scanPool', { poolId: this.role2PoolId || undefined }).catch((err) => {
                        console.error('Passive pool scan failed:', err) // eslint-disable-line no-console
                    })
                }
            },
        },
    },
    created: async function () {
        /* Default the pool selector to the wallet-prover-compatible pool
           (the accepted 2-out today); fall back to the newest role-2 entry
           when none has passed its web acceptance yet. */
        const compatible = getProverPool(this.getNetwork)
        this.role2PoolId = (compatible && (compatible.shape || '').startsWith('role2'))
            ? compatible.id
            : (this.role2Pools[0] ? this.role2Pools[0].id : null)

        /* NOTE: each fetch below is guarded INDEPENDENTLY — one failing
           call (e.g. a flaky CoinGecko/Solana RPC) must not skip or zero
           the OTHER balances (a thrown getBalance previously left BOTH
           the BCH and PUSD displays at their zero/init values). */

        /* Retrieve the current BCH balance (for Naked Vault) — RAW satoshis
           (the display formats them exactly; see bchDisplay). */
        try {
            const balance = await this.getBalance('BCH', 'USD')
            this.bchBalance = balance ? balance.satoshis : null
        } catch (err) {
            console.error('BCH balance fetch failed:', err) // eslint-disable-line no-console
            this.bchBalance = null
        }

        /* Retrieve the transparent PUSD (CashToken) balance (for Naked Cash),
           if the active network tracks a PUSD category. */
        const category = getTokenCategory(this.getNetwork, 'PUSD')
        if (category) {
            try {
                this.pusdBalanceRaw = await this.getTokenBalance('BCH', category)
            } catch (err) {
                console.error('PUSD balance fetch failed:', err) // eslint-disable-line no-console
                this.pusdBalanceRaw = null
            }
        }

        /* Derive the Solana account (same seed) and fetch its balance
           (for Naked Vault). Only once a wallet exists (master seed set). */
        if (this.getMasterSeed) {
            const solAccount = solanaAccountFromEntropy(this.getMasterSeed)
            this.solAddress = solAccount.address

            try {
                this.solBalance = await fetchSolBalance(solAccount.address)
            } catch (err) {
                console.error('SOL balance fetch failed:', err) // eslint-disable-line no-console
                this.solBalance = null
            }
        }

        /* Role-2 blank inventory: fetch the wallet's token UTXOs and count
           the exact blank shape (pool category + mutable NFT + empty
           commitment + 0 FT). 2 blanks per lock — against the SELECTED
           pool's category. */
        await this.refreshPoolBlankInfo()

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
           scan on mount. The scan fetches the note mailbox (the off-chain
           NP01 packets addressed to this wallet's delivery point) and
           records any received notes — the recipient sees an incoming
           transfer the moment they open their Nito Cash wallet. Guarded
           fire-and-forget: a scan failure never blocks the view (the
           single-flight scanPool reuses any in-flight promise). */
        /* B3 — the passive receive leg: on the SHIELDED wallet, run a pool
           scan on mount — FOR THE SELECTED POOL (the registry DEFAULT is the
           old 2-out pool; the role-2 packets + the transfer actions live in
           the selected pool's chain, so a default-pool scan finds NEITHER).
           The scan fetches the note mailbox (the off-chain NP01 packets
           addressed to this wallet's delivery point) and records any
           received notes — the recipient sees an incoming transfer the
           moment they open their Nito Cash wallet. Guarded fire-and-forget:
           a scan failure never blocks the view (the single-flight scanPool
           reuses any in-flight promise for the SAME pool). */
        if (this.wallet.id === 'nito-cash' && this.getMasterSeed) {
            this.$store.dispatch('pool/scanPool', { poolId: this.role2PoolId || undefined }).catch((err) => {
                console.error('Passive pool scan failed:', err) // eslint-disable-line no-console
            })

            /* The multi6 pool's chain scan (display-only cache — the
               wallet's notes record at action time, so this only warms the
               scan state + validates the chain; the same fire-and-forget
               guard as the role-2 leg). */
            if (this.multi6Pool) {
                this.$store.dispatch('pool/scanPool', { poolId: this.multi6Pool.id }).catch((err) => {
                    console.error('Passive multi6 scan failed:', err) // eslint-disable-line no-console
                })
            }
        }
    },
}
</script>
