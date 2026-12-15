<!-- apps/web/src/views/Concierge/Desk/QuantumVault.vue

     LIVE — the Quantum Vault guest service (door 01): the in-wallet
     post-quantum savings vault. This is the REAL product surface over
     store/modules/quantumvault.js — the panel derives the vault's three
     legs from the wallet's own seed (m/20561'/coin'/account'/100'/0'/index'/leg',
     hardened-only), scans the vault lock's UTXOs over the Fulcrum cluster, and
     drives the three chain actions, each pre-broadcast VM-gated:

       · CREATE/DEPOSIT — fund the vault lock from the wallet's plain UTXOs
       · WITHDRAW       — the hybrid spend: the wallet's Schnorr signature AND
                          the vault's stateless SLH-DSA-128s (FIPS 205) key;
                          the remainder re-vaults to the same lock
       · Q-DAY ESCAPE   — the pure-PQ sweep (zero OP_CHECKSIG): the hidden
                          escape key, revealed on use

     Honest descriptor (never hidden behind branding):
       Schnorr + SLH-DSA-128s hybrid · Q-Day escape · scheme 100'

     The scheme's specification source (clean-room, on chain):
       bitcoincashresearch.org/t/…/2745 (the Universal Hybrid wrapper) — the
       live mainnet spends it was pinned against are committed under
       tests/fixtures/quantum-vault/ (see PROVENANCE.md).

     NOTHING here is a preview: every action touches the chain through the
     session store (quantumvault/*). The keys live in RAM only and re-derive
     from the seed phrase alone (12 or 24 words) — no extra backup, nothing
     key-shaped persists.

     Tailwind only (Phase D): no scoped CSS, all colours via @theme tokens so
     the light/dark switch keeps working.
-->
<template>
    <div class="flex flex-col shrink-0">

        <!-- Back to the guest-services landing. -->
        <div class="flex items-center justify-between gap-[10px] pt-[10px]">
            <Button
                @click="$emit('back')"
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
                <!-- Vault glyph: a Merkle root over two leaves. -->
                <div class="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-secondary text-secondary-fg shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor"
                        stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 3.2 19 7v10l-7 3.8L5 17V7l7-3.8Z" />
                        <path d="M12 12v8.8" />
                        <path d="M5 7l7 5 7-5" />
                    </svg>
                </div>

                <div class="min-w-0">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        Guest service &middot; 01
                    </div>

                    <div class="mt-[2px] flex items-start justify-between gap-[8px]">
                        <h1 class="text-[20px] font-bold leading-[26px]">
                            Quantum Vault
                        </h1>

                        <span class="shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass('gold')">
                            Live &middot; in-wallet
                        </span>
                    </div>

                    <p class="mt-[5px] text-[12px] leading-[17px] text-fg-muted">
                        Post-quantum savings for Bitcoin Cash. Two locks — your wallet's Schnorr
                        signature <em>and</em> a stateless SLH-DSA-128s (FIPS 205) key — with a hidden
                        Q-Day escape. Schnorr + SLH-DSA hybrid &middot; Q-Day escape &middot; scheme 100&prime;.
                    </p>
                </div>
            </div>
        </section>

        <!-- ============================================================
             THE VAULT — keys derived from THIS wallet's seed; the chain
             state scanned from the vault lock's scripthash.
             ============================================================ -->
        <section class="shrink-0 mt-[10px] overflow-hidden rounded-[16px] border border-hr bg-box-bg">
            <div class="flex items-center justify-between gap-[10px] border-b border-hr p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    Your vault
                </div>

                <span class="rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass(vaultTone)">
                    {{ vaultStateLabel }}
                </span>
            </div>

            <!-- No wallet: the honest gate. -->
            <div v-if="initState === 'no-seed'" class="p-[14px]">
                <p class="text-[11px] leading-[15px] text-fg-muted">
                    Restore or create a wallet first — the Quantum Vault derives its keys from
                    your wallet's own seed, and there is nothing to hold without one.
                </p>
            </div>

            <!-- Deriving: the two SLH keygens are the one heavy step. -->
            <div v-else-if="initState === 'deriving'" class="p-[14px]">
                <p class="text-[11px] leading-[15px] text-fg-muted">
                    Deriving your vault keys from this wallet's seed (two stateless hash-tree
                    key generations — a few seconds)&hellip;
                </p>
            </div>

            <!-- Ready: the balance + the key/lock record. -->
            <template v-else>
                <div class="p-[14px]">
                    <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                        Vault balance
                    </div>

                    <div class="mt-[4px] flex items-baseline gap-[6px]">
                        <span class="text-[24px] font-bold tabular-nums leading-[28px]">
                            {{ totalSats }}
                        </span>
                        <span class="text-[11px] font-semibold text-fg-muted">satoshis</span>
                    </div>

                    <div class="mt-[8px] flex flex-col gap-[5px] text-[12px] leading-[16px] text-fg-muted">
                        <div>Vault: <span class="font-semibold">#{{ accountIndex }}</span> (account index — re-key advances to #{{ accountIndex + 1 }})</div>
                        <div>Derivation: <span class="font-semibold">{{ vaultPath }}</span> (hardened-only)</div>
                        <div>Network: <span class="font-semibold uppercase">{{ vaultNetwork }}</span> &middot; P2SH20 lock</div>
                        <div class="break-all">Vault lock: <span class="font-mono text-[11px]">{{ vaultLockHex }}</span></div>
                        <div>Keys live in RAM only — recoverable from your seed phrase alone (12 or 24 words).</div>
                    </div>

                    <!-- The vault's token holdings (v2): one row per category. -->
                    <div v-if="holdingsRows.length > 0" class="mt-[10px] border-t border-hr pt-[8px]">
                        <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                            Vault holdings (CashTokens)
                        </div>
                        <div class="mt-[4px] flex flex-col gap-[3px] text-[12px] leading-[16px]">
                            <div v-for="row of holdingsRows" :key="row.categoryHex" class="flex items-baseline justify-between gap-[8px]">
                                <span class="font-mono text-[11px] text-fg-muted">{{ shortCategory(row.categoryHex) }}</span>
                                <span class="tabular-nums font-semibold">{{ row.amount.toString() }}</span>
                                <span class="text-[11px] text-fg-muted">{{ row.utxoCount }} UTXO{{ row.utxoCount === 1 ? '' : 's' }} &middot; {{ row.satoshis }} sats</span>
                            </div>
                        </div>
                        <p class="mt-[4px] text-[11px] leading-[16px] text-fg-muted">
                            Tokens held by the vault — move them out through the hybrid withdrawal
                            (the sweep-target picker below re-vaults the payload with the sats you
                            take). Not counted in the BCH balance.
                        </p>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-[10px] border-t border-hr p-[14px]">
                    <Button
                        @click="refresh"
                        label="Re-scan"
                        small
                        secondary
                        :loading="busy"
                        :disabled="busy" />

                    <span class="text-[12px] leading-[16px] text-fg-muted">
                        Every spend is verified on the BCH_2026_05 VM before it is broadcast.
                    </span>
                </div>
            </template>
        </section>

        <!-- ============================================================
             THE ACTIONS — deposit / withdraw / the Q-Day escape.
             ============================================================ -->
        <section v-if="initState === 'ready'" class="shrink-0 mt-[10px] overflow-hidden rounded-[16px] border border-hr bg-box-bg">
            <div class="flex items-center justify-between gap-[10px] border-b border-hr p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    Vault actions
                </div>

                <span class="rounded-full px-[8px] py-[2px] text-[11px] font-bold uppercase tracking-[0.12em]" :class="toneClass(busy ? 'primary' : 'muted')">
                    {{ busy ? 'Signing or scanning…' : 'Idle' }}
                </span>
            </div>

            <!-- CREATE / DEPOSIT. -->
            <div class="border-t border-hr p-[14px] first:border-t-0">
                <div class="text-[12px] font-semibold">Create / deposit</div>
                <p class="mt-[2px] text-[12px] leading-[16px] text-fg-muted">
                    Fund the vault from this wallet's plain (tokenless) UTXOs. Change returns to
                    your wallet; the deposit locks to the vault.
                </p>

                <div class="mt-[8px] flex flex-wrap items-end gap-[8px]">
                    <label class="flex flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Amount (satoshis)</span>
                        <input
                            v-model="depositSats"
                            type="number"
                            min="546"
                            step="1"
                            inputmode="numeric"
                            class="input-base w-[150px]"
                            placeholder="e.g. 50000" />
                    </label>

                    <Button
                        @click="handleCreate"
                        label="Deposit to vault"
                        small
                        :loading="busy"
                        :disabled="busy || !depositAmount || !depositCategoryValid" />
                </div>

                <!-- v2: the optional token deposit — moves ALL the wallet's
                     fungible units of the category into the vault. -->
                <label class="mt-[8px] flex flex-col gap-[4px]">
                    <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">
                        Token category (hex, optional — deposits all your fungible units)
                    </span>
                    <input
                        v-model="depositTokenCategory"
                        type="text"
                        class="input-base"
                        placeholder="64 hex chars, e.g. 050b5934bea9… (leave empty for a BCH-only deposit)" />
                </label>
                <p class="mt-[4px] text-[11px] leading-[16px] text-fg-muted">
                    Optional: paste a CashToken category to move this wallet's whole fungible
                    holding of it into the vault (>= 1,000 sats carrier; NFT-carrying UTXOs of
                    the category are refused, never burned).
                </p>
            </div>

            <!-- WITHDRAW (the hybrid spend). -->
            <div class="border-t border-hr p-[14px]">
                <div class="text-[12px] font-semibold">Withdraw (hybrid)</div>
                <p class="mt-[2px] text-[12px] leading-[16px] text-fg-muted">
                    The two-lock spend: your wallet's Schnorr signature AND the vault's SLH-DSA
                    key. The remainder re-vaults to the same lock.
                </p>

                <div class="mt-[8px] flex flex-wrap items-end gap-[8px]">
                    <!-- v2: the sweep target — the largest tokenless UTXO (the
                         default) or one of the vault's token holdings (the
                         tokens re-vault with the remainder — the token exit
                         path, since the escape covers plain BCH only). -->
                    <label v-if="holdingsList.length > 0" class="flex flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Sweep target</span>
                        <select v-model="withdrawTarget" class="input-base w-[170px]">
                            <option value="bch">BCH (largest UTXO)</option>
                            <option v-for="holding of holdingsList" :key="holding.txid + ':' + holding.vout" :value="holding.txid + ':' + holding.vout">
                                {{ shortCategory(holding.categoryHex) }} ({{ holding.amount.toString() }})
                            </option>
                        </select>
                    </label>

                    <label class="flex flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Amount (satoshis)</span>
                        <input
                            v-model="withdrawSats"
                            type="number"
                            min="546"
                            step="1"
                            inputmode="numeric"
                            class="input-base w-[150px]" />
                    </label>

                    <label class="flex min-w-0 flex-1 flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Recipient</span>
                        <input
                            v-model="withdrawTo"
                            type="text"
                            class="input-base"
                            placeholder="bitcoincash:…" />
                    </label>

                    <Button
                        @click="handleWithdraw"
                        label="Withdraw"
                        small
                        :loading="busy"
                        :disabled="busy || !withdrawAmount || !withdrawTo" />
                </div>

                <p class="mt-[6px] text-[11px] leading-[16px] text-fg-muted">
                    Fee: {{ withdrawFee }} sats ({{ isV5 ? 'byte-oracle on the v5 wire' : 'mainnet-measured' }}) &middot; the PQ signature takes ~10-20 s in-browser.
                    <span v-if="holdingsList.length > 0">A token target re-vaults its full payload with the remainder.</span>
                </p>
            </div>

            <!-- Q-DAY ESCAPE (the pure-PQ sweep). -->
            <div class="border-t border-hr p-[14px]">
                <div class="text-[12px] font-semibold">Q-Day escape (PQ-only)</div>
                <p class="mt-[2px] text-[12px] leading-[16px] text-fg-muted">
                    The emergency sweep: the hidden escape key alone (zero classical checks).
                    Use it when you no longer trust classical cryptography — it reveals the
                    escape key and sweeps this vault's balance. After an escape, RE-KEY below
                    to move to fresh keys and restore the two-lock posture.
                </p>

                <div class="mt-[8px] flex flex-wrap items-end gap-[8px]">
                    <!-- v5 only: the Mode-1 escape is token-aware (the
                         ephemeral-key path) — a holding sweeps sats AND
                         payload WHOLE. rev-3.0 keeps no picker here (its
                         escape is token-blind; holdings exit via the
                         hybrid withdrawal). -->
                    <label v-if="isV5 && holdingsList.length > 0" class="flex flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Sweep target</span>
                        <select v-model="escapeTarget" class="input-base w-[170px]">
                            <option value="bch">BCH (largest UTXO)</option>
                            <option v-for="holding of holdingsList" :key="holding.txid + ':' + holding.vout" :value="holding.txid + ':' + holding.vout">
                                {{ shortCategory(holding.categoryHex) }} ({{ holding.amount.toString() }})
                            </option>
                        </select>
                    </label>

                    <label class="flex min-w-0 flex-1 flex-col gap-[4px]">
                        <span class="text-[11px] font-bold uppercase tracking-[0.18em] text-fg-muted">Recipient</span>
                        <input
                            v-model="escapeTo"
                            type="text"
                            class="input-base"
                            placeholder="bitcoincash:…" />
                    </label>

                    <Button
                        @click="handleEscape"
                        label="Escape"
                        small
                        :loading="busy"
                        :disabled="busy || !escapeTo || totalSats <= escapeFee" />
                </div>

                <p class="mt-[6px] text-[11px] leading-[16px] text-fg-muted">
                    Fee: {{ escapeFee }} sats ({{ isV5 ? 'byte-oracle on the v5 wire' : 'mainnet-measured' }}) &middot; sweeps the largest vault UTXO (balance &minus; fee).
                    <template v-if="isV5">
                        Token-aware — the v5 escape sweeps a holding's sats AND payload whole (the ephemeral-key Q-Day path).
                    </template>
                    <template v-else>
                        BCH only — the escape's on-chain commitment builder is token-blind, so token holdings exit through the
                        hybrid withdrawal instead.
                    </template>
                </p>
            </div>

            <!-- RE-KEY (the post-escape hygiene flow, v2). -->
            <div class="border-t border-hr p-[14px]">
                <div class="text-[12px] font-semibold">Re-key (post-escape hygiene)</div>
                <p class="mt-[2px] text-[12px] leading-[16px] text-fg-muted">
                    Rotates this vault to fresh keys: derives the vault at the next account
                    index (same seed phrase — no new backup) and sweeps every UTXO and
                    token holding DIRECTLY into the new lock. Funds never pass through a
                    transparent address. Recommended after any escape (the escape key becomes
                    public the moment it is used) or whenever you want fresh keys.
                </p>

                <div class="mt-[8px] flex flex-wrap items-center gap-[8px]">
                    <Button
                        @click="handleRekey"
                        label="Re-key vault"
                        small
                        secondary
                        :loading="busy"
                        :disabled="busy || (totalSats === 0 && holdingsList.length === 0)" />
                    <span class="text-[12px] leading-[16px] text-fg-muted">
                        &rarr; vault #{{ accountIndex + 1 }}
                    </span>
                </div>

                <p class="mt-[6px] text-[11px] leading-[16px] text-fg-muted">
                    Fee: {{ withdrawFee }} sats per swept UTXO ({{ isV5 ? 'byte-oracle on the v5 wire' : 'mainnet-measured' }}) &middot; the sweep spends one
                    two-lock withdrawal per vault UTXO, payloads riding — vault #{{ accountIndex }} ends empty
                    and this panel switches to #{{ accountIndex + 1 }}. A failed sweep is resumable: re-run it.
                </p>
            </div>

            <!-- The last broadcast result. -->
            <div v-if="lastTxid" class="border-t border-hr p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    Last broadcast
                </div>
                <div class="mt-[4px] break-all font-mono text-[12px] leading-[16px]">
                    {{ lastTxid }}
                </div>
            </div>
        </section>

        <!-- ============================================================
             VAULT RECORD — the product's real figures.
             ============================================================ -->
        <section v-if="initState === 'ready'" class="shrink-0 mt-[10px] overflow-hidden rounded-[16px] border border-hr bg-box-bg">
            <div class="p-[14px]">
                <div class="text-[11px] font-bold uppercase tracking-[0.22em] text-fg-muted">
                    Vault record
                </div>

                <div class="mt-[8px] flex flex-col gap-[6px] text-[11px] leading-[15px]">
                    <div v-for="row of factRows" :key="row.k" class="flex gap-[10px]">
                        <div class="w-[86px] shrink-0 font-semibold">{{ row.k }}</div>
                        <div class="min-w-0 flex-1 text-fg-muted">{{ row.v }}</div>
                    </div>
                </div>
            </div>

            <div class="border-t border-hr p-[14px]">
                <h6 class="dark">DO NOT DISTURB</h6>

                <ul class="flex flex-col gap-[5px] text-[11px] leading-[15px] text-fg-muted">
                    <li v-for="(item, index) of boundaries" :key="index" class="flex gap-[8px]">
                        <span>&middot;</span>
                        <span>{{ item }}</span>
                    </li>
                </ul>
            </div>

            <div class="border-t border-hr p-[14px] text-[11px] leading-[15px]">
                <a
                    href="https://bitcoincashresearch.org/t/universal-hybrid-post-quantum-wrapper-and-slh-dsa-sha2-128s-verifier-in-bitcoin-cash-script/2745"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="font-semibold text-fg-link underline decoration-hr underline-offset-2">
                    Read the Universal Hybrid wrapper specification &rarr;
                </a>
            </div>
        </section>
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapState } from 'vuex'

/* Import components. */
import { Button } from '@/components'

/* The fee constants (the byte-oracle economics — template-split). */
import {
    QV_ESCAPE_FEE,
    QV_V5_ESCAPE_FEE,
    QV_V5_WITHDRAW_FEE,
    QV_WITHDRAW_FEE,
} from '@/store/modules/quantumvault.js'

export default {
    components: {
        Button,
    },
    data: () => {
        return {
            /* The panel's init lifecycle: 'deriving' -> 'ready' | 'no-seed'. */
            initState: 'deriving',

            /* The action forms. */
            depositSats: '',
            withdrawSats: '',
            withdrawTo: '',
            escapeTo: '',
            depositTokenCategory: '',
            /* 'bch' = the largest tokenless UTXO, or 'txid:vout' = a holding. */
            withdrawTarget: 'bch',
            /* The v5 escape's target (same convention — only rendered when
               the session is v5 AND holdings exist). */
            escapeTarget: 'bch',

            /* The vault record (the REAL product figures) — the Costs row is
               template-bound (the computed factRows swaps it). */
            facts: [
                { k: 'Scheme', v: "100' — Universal Hybrid + Q-Day Escape (live on mainnet)" },
                { k: 'PQ key', v: 'SLH-DSA-SHA2-128s (FIPS 205) · stateless · 32-B public key · 7,856-B signature · SHA-256 only' },
                { k: 'Locks', v: "Withdraw = Schnorr AND SLH-DSA · Escape = SLH-DSA only (hidden until used)" },
                { k: 'Derivation', v: "m/20561'/coin'/account'/100'/0'/index'/leg' — hardened-only, from your wallet's own seed" },
                { k: 'Format', v: 'P2SH20 · every spend VM-gated on BCH_2026_05 before broadcast' },
            ],
        }
    },
    computed: {
        /* (The vuex-shim's mapState is object-form only — the fn receives
           the reactive ROOT state.) */
        ...mapState({
            busy: (state) => state.quantumvault.busy,
            totalSats: (state) => state.quantumvault.totalSats,
            params: (state) => state.quantumvault.params,
            lastTxid: (state) => state.quantumvault.lastTxid,
            accountIndex: (state) => state.quantumvault.accountIndex,
        }),

        /* The derived keyset's public path + network (from the store). */
        vaultPath() {
            return this.$store.state.quantumvault.keys?.path ?? "m/20561'/…/100'/0'/0'"
        },
        vaultNetwork() {
            return this.$store.state.quantumvault.network ?? 'mainnet'
        },

        /* The vault lock, hex (the address counterpart for the P2SH20 lock). */
        vaultLockHex() {
            return this.params?.vaultLock
                ? Array.from(this.params.vaultLock).map((b) => b.toString(16).padStart(2, '0')).join('')
                : ''
        },

        /* The parsed form amounts (sats; invalid input -> null). */
        depositAmount() {
            const sats = Number.parseInt(this.depositSats, 10)
            return Number.isInteger(sats) && sats >= 546 ? sats : null
        },
        withdrawAmount() {
            const sats = Number.parseInt(this.withdrawSats, 10)
            return Number.isInteger(sats) && sats >= 546 ? sats : null
        },

        /* The session's template binding (the flag's default or the
           scan-probed one — drives the fees + the copy below). */
        isV5() {
            return this.$store.getters['quantumvault/vaultTemplate'] === 'v5'
        },

        /* The fee lines (template-split: the rev-3.0 constants are
           live-measured on mainnet; the v5 constants are the byte-oracle
           over the v5 wire shapes). */
        withdrawFee() {
            return this.isV5 ? QV_V5_WITHDRAW_FEE : QV_WITHDRAW_FEE
        },
        escapeFee() {
            return this.isV5 ? QV_V5_ESCAPE_FEE : QV_ESCAPE_FEE
        },

        /* The vault record's rows — the Costs row is template-bound. */
        factRows() {
            return [
                ...this.facts,
                {
                    k: 'Costs',
                    v: this.isV5
                        ? `${QV_V5_WITHDRAW_FEE.toLocaleString('en-US')} sats per withdrawal · ${QV_V5_ESCAPE_FEE.toLocaleString('en-US')} per escape (byte-oracle on the v5 wire shapes, ~1.15 sat/B)`
                        : `${QV_WITHDRAW_FEE.toLocaleString('en-US')} sats per withdrawal · ${QV_ESCAPE_FEE.toLocaleString('en-US')} per escape (~1.15 sat/B, mainnet-measured)`,
                },
            ]
        },

        /* What the vault does NOT give you (yet) — the token leg is
           template-split: rev-3.0's escape is token-blind (the honest
           pointer to the hybrid withdrawal); v5's Mode-1 escape is
           token-aware (holdings sweep whole through it too). */
        boundaries() {
            return [
                "The escape key is HIDDEN until used — an escape spend reveals it. Use the normal two-lock withdrawal whenever you can.",
                'SLH-DSA is stateless: there is no signature counter to lose, and reuse/restores are safe.',
                'The PQ signature is 7,856 B of hash-tree math — a spend takes ~10-20 s in-browser.',
                'One vault UTXO per action (largest first) — repeat the action for multiple deposits.',
                this.isV5
                    ? 'CashTokens in the vault are held as vault holdings — they exit WHOLE through the hybrid withdrawal OR the token-aware v5 escape; NFT-carrying deposits are refused, never burned.'
                    : 'CashTokens in the vault are held as vault holdings — moved out through the hybrid withdrawal (the escape is token-blind); NFT-carrying deposits are refused, never burned.',
            ]
        },

        /* v2: the vault's token holdings (the grouped display rows + the
           raw picker list) — direct getter access (the shim-safe form). */
        holdingsRows() {
            return this.$store.getters['quantumvault/vaultHoldingsByCategory'] ?? []
        },
        holdingsList() {
            return this.$store.getters['quantumvault/vaultHoldings'] ?? []
        },

        /* The deposit's category field: empty (BCH-only) or a full 32-B hex. */
        depositCategoryValid() {
            return this.depositTokenCategory.trim() === ''
                || /^[0-9a-fA-F]{64}$/.test(this.depositTokenCategory.trim())
        },


        /* The vault chip. */
        vaultTone() {
            if (this.initState === 'ready') {
                return this.busy ? 'primary' : 'gold'
            }
            return 'muted'
        },
        vaultStateLabel() {
            if (this.initState === 'no-seed') {
                return 'No wallet'
            } else if (this.initState === 'deriving') {
                return 'Deriving keys'
            }
            return this.busy ? 'Busy' : 'Ready'
        },
    },
    methods: {
        ...mapActions('quantumvault', ['init', 'scanVaultUtxos', 'createVault', 'withdraw', 'escape', 'rekey']),

        /**
         * The short category display (the Ledger panel's pattern).
         */
        shortCategory(categoryHex) {
            return categoryHex.length > 12
                ? `${categoryHex.slice(0, 8)}…${categoryHex.slice(-4)}`
                : categoryHex
        },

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
         * Re-scan the vault's UTXOs (the "Check for incoming" pattern).
         */
        async refresh() {
            await this.scanVaultUtxos()
        },

        /**
         * Deposit to the vault (CREATE/DEPOSIT) — the mapped store action.
         */
        async handleCreate() {
            if (!this.depositAmount) {
                return
            }
            /* The optional category leg (v2): empty = a BCH-only deposit. */
            const tokenCategoryHex = this.depositTokenCategory.trim()
            /* The store displays every action error (displayError + rethrow)
               as a notification — swallow the rejection here so a failed
               action does not ALSO surface as an unhandled promise
               rejection in the console. */
            await this.createVault({
                satoshis: this.depositAmount,
                ...(tokenCategoryHex !== '' ? { tokenCategoryHex } : {}),
            }).catch(() => {})
        },

        /**
         * The hybrid withdrawal — the mapped store action.
         */
        async handleWithdraw() {
            if (!this.withdrawAmount || !this.withdrawTo) {
                return
            }
            /* v2: a holding target withdraws THAT token-bearing UTXO (the
               tokens re-vault with the remainder — the token exit path). */
            if (this.withdrawTarget !== 'bch') {
                const [holdingTxid, vout] = this.withdrawTarget.split(':')
                const holdingVout = Number.parseInt(vout, 10)
                await this.withdraw({ satoshis: this.withdrawAmount, recipientAddress: this.withdrawTo, holdingTxid, holdingVout }).catch(() => {})
                return
            }
            /* See handleCreate — the store already displayed the error. */
            await this.withdraw({ satoshis: this.withdrawAmount, recipientAddress: this.withdrawTo }).catch(() => {})
        },

        /**
         * The Q-Day escape — the mapped store action. v5 only: a holding
         * target sweeps sats AND payload whole (the token-aware Mode-1
         * path); rev-3.0 stays BCH-only (the honest refusal lives in the
         * store action).
         */
        async handleEscape() {
            if (!this.escapeTo) {
                return
            }
            /* See handleCreate — the store already displayed the error. */
            if (this.isV5 && this.escapeTarget !== 'bch') {
                const [holdingTxid, vout] = this.escapeTarget.split(':')
                const holdingVout = Number.parseInt(vout, 10)
                await this.escape({ recipientAddress: this.escapeTo, holdingTxid, holdingVout }).catch(() => {})
                return
            }
            await this.escape({ recipientAddress: this.escapeTo }).catch(() => {})
        },

        /**
         * RE-KEY — the mapped store action (the post-escape hygiene flow:
         * sweep everything into the next index's fresh lock, then the store
         * switches this panel to the new vault).
         */
        async handleRekey() {
            /* See handleCreate — the store already displayed the error. */
            await this.rekey().catch(() => {})
        },
    },
    async mounted() {
        /* Derive the vault keys (lazy — the 2 SLH keygens) + scan the
           lock's UTXOs. A missing wallet seed settles the honest no-seed
           state; any other failure keeps the deriving state's message. */
        try {
            await this.init()
            await this.scanVaultUtxos()
            this.initState = 'ready'
        } catch (_error) {
            this.initState = 'no-seed'
        }
    },
}
</script>
