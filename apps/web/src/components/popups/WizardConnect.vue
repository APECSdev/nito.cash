<template>
    <Teleport to="body">
        <Transition name="wc-fade">
            <div
                v-show="active"
                class="fixed inset-0 z-[9999] flex items-end justify-center p-0 sm:items-center sm:p-[24px]"
                role="dialog"
                aria-modal="true"
                aria-label="Connect your wallet"
            >
                <!-- Backdrop (click to close). -->
                <div class="absolute inset-0 bg-[rgba(6,9,16,0.62)] backdrop-blur-[6px] [-webkit-backdrop-filter:blur(6px)]" @click="close"></div>

                <!-- Card (bottom-sheet on phones, centered dialog ≥sm). -->
                <div class="wc-card relative w-full max-w-[440px] max-h-[92vh] overflow-y-auto bg-list-bg text-fg border border-solid border-frame-border rounded-t-[28px] shadow-[0_-12px_48px_rgba(0,0,0,0.45),0_30px_90px_rgba(0,0,0,0.35)] p-[18px] pb-[20px] sm:rounded-[28px] sm:p-[22px] sm:pb-[24px] [-webkit-overflow-scrolling:touch]">
                    <div class="flex items-start justify-between gap-[12px]">
                        <div>
                            <div class="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-primary">WizardConnect</div>
                            <h3 class="text-[22px] leading-[28px] font-normal mt-[2px]">Connect your wallet</h3>
                        </div>
                        <button class="flex items-center justify-center w-[32px] h-[32px] rounded-full text-fg-muted bg-transparent border-0 cursor-pointer transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12" @click="close" aria-label="Close">✕</button>
                    </div>

                    <div class="mt-[10px]">
                        <p class="text-[14px] leading-[20px] tracking-[0.25px] text-fg-muted">
                            Scan the QR — or paste the Connection URI — with a
                            WizardConnect-compatible wallet (Selene, Paytaca, Cashonize, …)
                            to make a Bitcoin Cash <strong>mainnet</strong> payment from your
                            own wallet. Your keys never leave it.
                        </p>

                        <!-- Not connected: the connect surface. -->
                        <div v-if="state !== 'connected'">
                            <div class="flex items-center justify-center min-h-[190px] mt-[12px] bg-white border border-solid border-outline-variant rounded-[16px] p-[14px]">
                                <div v-if="state === 'connecting' && !qrUri" class="w-[130px] h-[130px]">
                                    <Animation type="loading" />
                                </div>

                                <AlphanumericQRCode
                                    v-else-if="qrUri"
                                    :value="qrUri"
                                    :size="184"
                                    foreground="#0a0c10"
                                    background="#ffffff"
                                />

                            </div>

                            <p v-if="state === 'connecting'" class="text-[13px] leading-[20px] text-fg-muted mt-[8px] text-center">Waiting for your wallet to scan…</p>
                            <p v-if="state === 'reconnecting'" class="wc-hint">Reconnecting to your wallet…</p>
                            <p v-if="error" class="text-[13px] leading-[20px] text-warning-text mt-[8px]">{{ error }}</p>

                            <button
                                v-if="state === 'idle' || state === 'disconnected'"
                                class="w-full mt-[10px] text-[13px] leading-[20px] text-primary bg-transparent border-0 cursor-pointer underline underline-offset-4"
                                @click="connect"
                            >
                                ↻ Generate a new connection QR
                            </button>

                            <div v-if="uri" class="mt-[12px]">
                                <div class="text-[11px] leading-[16px] text-fg-muted mb-[4px]">Connection URI — paste into a desktop wallet (e.g. Cashonize → Connect to dApp)</div>
                                <button class="w-full font-mono text-[12px] leading-[16px] text-fg bg-input-bg border border-solid border-input-border rounded-[12px] pt-[7px] pb-[7px] px-[10px] cursor-pointer overflow-hidden whitespace-nowrap text-ellipsis transition-[border-color] duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:border-input-active" @click="copyUri" :title="'Click to copy the connection URI'">
                                    {{ copiedUri ? 'copied ✓' : uri.slice(0, 36) + '…' }}
                                </button>
                            </div>

                            <!-- More ways to connect: the injected EIP-1193
                                 provider (MetaMask). Shares the SAME session
                                 store as Settings (store/modules/metamask.js)
                                 — one connection, one source of truth. -->
                            <div class="mm-connect mt-[16px] pt-[14px] border-t border-solid border-outline-variant">
                                <div class="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-fg-muted mb-[8px]">Or connect with</div>

                                <div v-if="!mmConnected">
                                    <button
                                        class="w-full flex items-center gap-[10px] rounded-full border border-solid border-outline bg-transparent pt-[11px] pb-[11px] pl-[14px] pr-[16px] cursor-pointer text-left transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12 disabled:opacity-55 disabled:cursor-default"
                                        :disabled="!mmInstalled || mmBusy"
                                        @click="connectMetaMask">
                                        <span class="w-[22px] h-[22px] rounded-full bg-secondary-container text-on-secondary-container text-[12px] leading-[22px] text-center font-bold shrink-0">M</span>
                                        <span class="flex flex-col items-start">
                                            <span class="text-[14px] leading-[20px] font-medium text-fg">MetaMask <span class="text-fg-muted">(Ethereum)</span></span>
                                            <span v-if="!mmInstalled" class="mm-hint text-[12px] leading-[16px] text-warning-text">Not detected in this browser</span>
                                            <span v-else class="text-[12px] leading-[16px] text-fg-muted">{{ mmBusy ? 'Waiting for MetaMask…' : 'Connect your ETH account — keys stay in MetaMask' }}</span>
                                        </span>
                                    </button>

                                    <p v-if="mmError" class="mm-error text-[13px] leading-[20px] text-warning-text mt-[8px]">{{ mmError }}</p>
                                </div>

                                <div v-else class="mm-connected flex items-center gap-[8px] flex-wrap">
                                    <span class="w-[8px] h-[8px] rounded-full bg-success shadow-[0_0_10px_var(--success)] animate-wc-pulse" aria-hidden="true"></span>
                                    <span class="text-[14px] leading-[20px] font-medium text-fg">MetaMask</span>
                                    <span class="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-success bg-success/12 rounded-full px-[8px] py-[2px]">{{ mmChainLabel }}</span>
                                    <span class="text-[13px] leading-[20px] text-fg-muted">{{ mmShortAddress }} · {{ mmBalance }} ETH</span>
                                    <button class="ml-auto text-[13px] leading-[20px] text-fg-muted bg-transparent border-0 cursor-pointer underline underline-offset-4 transition-colors duration-150 hover:text-fg" @click="disconnectMetaMask">Disconnect</button>
                                </div>

                                <!-- The LEDGER (BCH) connector row — the hardware-wallet
                                     session (store/modules/ledger.js), the same listing
                                     contract as the MetaMask row: not-supported → connect
                                     → connected pill. Keys never leave the device. -->
                                <div v-if="!hwConnected" class="mt-[10px]">
                                    <button
                                        class="w-full flex items-center gap-[10px] rounded-full border border-solid border-outline bg-transparent pt-[11px] pb-[11px] pl-[14px] pr-[16px] cursor-pointer text-left transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12 disabled:opacity-55 disabled:cursor-default"
                                        :disabled="!hwSupported || hwBusy"
                                        @click="connectLedger">
                                        <span class="w-[22px] h-[22px] rounded-full bg-secondary-container text-on-secondary-container text-[12px] leading-[22px] text-center font-bold shrink-0">L</span>
                                        <span class="flex flex-col items-start">
                                            <span class="text-[14px] leading-[20px] font-medium text-fg">Ledger <span class="text-fg-muted">(BCH)</span></span>
                                            <span v-if="!hwSupported" class="hw-hint text-[12px] leading-[16px] text-warning-text">Not supported in this browser</span>
                                            <span v-else class="text-[12px] leading-[16px] text-fg-muted">{{ hwBusy ? 'Waiting for device…' : 'Connect your Ledger — keys stay on the device' }}</span>
                                        </span>
                                    </button>

                                    <p v-if="hwError" class="hw-error text-[13px] leading-[20px] text-warning-text mt-[8px]">{{ hwError }}</p>
                                </div>

                                <div v-else class="hw-connected flex items-center gap-[8px] flex-wrap mt-[10px]">
                                    <span class="w-[8px] h-[8px] rounded-full bg-success shadow-[0_0_10px_var(--success)] animate-wc-pulse" aria-hidden="true"></span>
                                    <span class="text-[14px] leading-[20px] font-medium text-fg">Ledger</span>
                                    <span class="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-success bg-success/12 rounded-full px-[8px] py-[2px]">BCH</span>
                                    <span class="text-[13px] leading-[20px] text-fg-muted">{{ hwShortAddress }} · {{ hwBalance }} BCH</span>
                                    <button class="ml-auto text-[13px] leading-[20px] text-fg-muted bg-transparent border-0 cursor-pointer underline underline-offset-4 transition-colors duration-150 hover:text-fg" @click="disconnectLedger">Disconnect</button>
                                </div>
                            </div>

                        </div>

                        <!-- Connected: the payment surface. -->
                        <div v-else>
                            <div class="flex items-center gap-[8px] mt-[4px]">
                                <span class="w-[8px] h-[8px] rounded-full bg-success shadow-[0_0_10px_var(--success)] animate-wc-pulse" aria-hidden="true"></span>
                                <span class="text-[16px] leading-[24px] font-medium">{{ walletName || 'Wallet' }}</span>
                                <span class="text-[11px] leading-[16px] font-medium tracking-[0.5px] uppercase text-success bg-success/12 rounded-full px-[8px] py-[2px]">mainnet</span>
                            </div>
                            <div v-if="payFromAddress" class="text-[13px] leading-[20px] text-fg-muted break-all mt-[6px]">
                                paying from <span class="text-fg">{{ payFromAddress }}</span>
                            </div>

                            <div class="flex flex-col gap-[7px] mt-[14px]">
                                <label for="wc-recipient" class="text-[12px] leading-[16px] font-medium tracking-[0.5px] uppercase text-fg-muted">Recipient</label>
                                <input id="wc-recipient" v-model="recipient" spellcheck="false" class="w-full bg-input-bg border border-solid border-input-border rounded-[12px] pt-[12px] pb-[12px] px-[14px] text-[16px] leading-[24px] text-fg break-all outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.2,0,0,1)] focus:border-input-active focus:shadow-[0_0_0_3px_ring]" />

                                <label for="wc-amount" class="text-[12px] leading-[16px] font-medium tracking-[0.5px] uppercase text-fg-muted">Amount (BCH)</label>
                                <input id="wc-amount" v-model="amount" inputmode="decimal" class="w-full bg-input-bg border border-solid border-input-border rounded-[12px] pt-[12px] pb-[12px] px-[14px] text-[16px] leading-[24px] text-fg outline-none transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.2,0,0,1)] focus:border-input-active focus:shadow-[0_0_0_3px_ring]" />

                                <div class="text-[13px] leading-[20px] text-fg-muted">Network fee: {{ feeDisplay }}</div>

                                <button class="w-full mt-[14px] py-[14px] px-[16px] rounded-full text-[15px] leading-[20px] tracking-[0.1px] font-medium text-primary-fg bg-primary border-0 cursor-pointer transition-[transform,opacity,box-shadow] duration-150 ease-[cubic-bezier(0.2,0,0,1)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)] active:scale-[0.98] disabled:opacity-55 disabled:cursor-default" @click="pay" :disabled="busy">
                                    {{ busy ? 'Waiting for wallet…' : 'Send via wallet' }}
                                </button>

                                <p v-if="error" class="wc-error">{{ error }}</p>

                                <div v-if="txid" class="mt-[10px]">
                                    <div class="w-[90px] h-[90px] mx-auto">
                                        <Animation type="pay-ok" />
                                    </div>
                                    <div class="text-[15px] leading-[20px] text-center text-success">
                                        Sent ✓
                                        <a :href="explorerUrl" target="_blank" rel="noopener" class="text-fg underline underline-offset-4">{{ txid.slice(0, 14) }}…{{ txid.slice(-8) }}</a>
                                    </div>
                                </div>
                            </div>

                            <button class="w-full mt-[12px] text-[13px] leading-[20px] text-fg-muted bg-transparent border-0 cursor-pointer underline underline-offset-4 transition-colors duration-150 hover:text-fg" @click="close">Disconnect wallet</button>
                        </div>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<script>
/* WizardConnect payment modal (hdwalletv1 protocol).
   Self-contained overlay (Teleport + fixed z-index): independent of the
   legacy .popup frame system, so visibility is deterministic on every
   viewport (phone / tablet / desktop).
   The dapp builds the full unsigned transaction from the wallet's shared
   xpub + quorum-verified UTXOs; the wallet signs (and broadcasts) it.
   The QR + Connection URI support BOTH phone scans and desktop wallets
   that paste the URI (e.g. Cashonize). */
import { ref, watch, onBeforeUnmount } from 'vue'
import { decodeHdPublicKey } from '@bitauth/libauth'
import { useWizardConnect, AlphanumericQRCode } from '@paytaca/wizardconnect-vue'
/* The relay transports messages as plain JSON, so the sign request must be
   JSON-safe — never raw BigInt/Uint8Array ("Do not know how to serialize a
   BigInt"). The tx goes as HEX (the Transaction | string union); source
   outputs use the TAGGED extended-JSON wire form (see external-wallet.js). */
import { transactionToHex } from '@wizardconnect/core/hdwalletv1-serialize'

import Animation from '@/components/Animation'
import { getCluster } from '@/lib/bch/provider'
import { getNetwork } from '@/lib/bch/networks'
import {
    buildPaymentTransaction,
    deriveChainAddress,
    fetchFeeSats,
    fetchSourceOutputs,
    parseBchToSats,
    parseRecipientAddress,
    selectCoins,
    signedTxidFromHex,
    sourceOutputToWire,
} from '@/lib/bch/external-wallet'

/* Import the pure Ethereum display helpers (the MetaMask connector row). */
import { chainName, shortAddress } from '@/lib/ethereum.js'

/* Default recipient — the builder's tip address (verified p2pkh). */
const TIP_ADDRESS = 'bitcoincash:qpv4n2kyy6w8n50n3xx4ty8etxekksuqnu44erzapf'

/* Resolve the wallet's HD PUBLIC NODE for a numeric child index (0 = Receive,
   1 = Change). The dapp manager only stores nodes for CANONICALLY-named paths
   (receive/change/defi via childIndexOfPathName) — a wallet that names its
   paths differently (e.g. Cashonize) leaves xpubNodes EMPTY, and the raw
   node from getXpubNode may also be unusable for derivation. So: direct
   lookup (validated), then name heuristics over the session paths, then
   positional (0 = receive, 1 = change). Returns undefined when nothing
   decodes to a derivation-capable node. */
function nodeIsDerivable(node) {
    return !!(node && typeof node === 'object' && node.publicKey instanceof Uint8Array && node.chainCode instanceof Uint8Array)
}

function resolveChainNode(manager, childIndex) {
    const direct = manager.getXpubNode(childIndex)
    if (nodeIsDerivable(direct)) {
        return direct
    }

    const paths = manager.getSessionPaths() || []
    const wanted = childIndex === 0 ? ['receive', '0'] : ['change', '1']
    for (const p of paths) {
        const lower = String(p.name || '').toLowerCase()
        if (wanted.some((n) => lower === n || lower.endsWith('/' + n) || lower.endsWith(n))) {
            const decoded = decodeHdPublicKey(p.xpub)
            if (typeof decoded !== 'string' && nodeIsDerivable(decoded.node)) {
                return decoded.node
            }
        }
    }

    /* Positional fallback: hdwalletv1 lists Receive first, Change second. */
    const byPos = paths[childIndex]
    if (byPos) {
        const decoded = decodeHdPublicKey(byPos.xpub)
        if (typeof decoded !== 'string' && nodeIsDerivable(decoded.node)) {
            return decoded.node
        }
    }
    return undefined
}

/* Resolve the wallet's path NAME for a numeric child index (0 = Receive,
   1 = Change). Names come from wallet_ready; match by "/N" suffix with a
   positional fallback. */
function pickPathName(manager, childIndex) {
    const paths = manager.getSessionPaths() || []
    const bySuffix = paths.find((p) => p.name && p.name.endsWith(`/${childIndex}`))
    if (bySuffix) {
        return bySuffix.name
    }
    return paths[childIndex] ? paths[childIndex].name : String(childIndex)
}

export default {
    components: {
        AlphanumericQRCode,
        Animation,
    },
    props: {
        /* Pre-mounted pattern (Transaction.vue): the parent keeps this modal
           mounted and toggles visibility via the `active` flag. */
        active: [Boolean, String],
    },
    setup(props) {
        const wc = useWizardConnect({
            dappName: 'Nito Cash',
            dappIcon: 'https://nito.cash/icons/192x192.png',
        })

        const recipient = ref(TIP_ADDRESS)
        const amount = ref('0.00005')
        const busy = ref(false)
        const localError = ref('')
        const txid = ref('')
        const feeDisplay = ref('—')
        const payFromAddress = ref('')
        const copiedUri = ref(false)
        let copiedUriTimer = null

        /* In-session address counters (avoid reuse within one session; the
           wallet's own counter governs across sessions). */
        let nextChange = 0

        /* Straight to the QR: opening the modal immediately initiates the
           relay connection (closing it ends the session). */
        /* `immediate: true` matters: the deep link (dashboard?connect=1) mounts
           the modal with active ALREADY true, so without immediate the watcher
           never fires and the modal sits empty (no connection, no QR). The
           Dashboard button path flips active after mount, which is why that
           path worked while the deep link showed an empty window. */
        watch(() => props.active, (isActive) => {
            if (isActive && (wc.state.value === 'idle' || wc.state.value === 'disconnected')) {
                console.log('[wizardconnect] modal opened → initiating connection')
                wc.connect()
            }
        }, { immediate: true })

        /* Scan BOTH shared chains (receive + change, indexes 0..SCAN_DEPTH-1)
           for funded plain-BCH addresses. Wallets rotate their deposit/change
           addresses, so the funds may sit at any index; the shared xpubs let
           the dapp derive them all, and inputPaths carries each input's own
           chain + address index so the wallet signs every input with its
           matching key. Current Fulcrum wants a STRING token filter; older
           builds take a boolean — try the string, fall back. */
        const SCAN_DEPTH = 20
        async function scanFundedUtxos(manager, cluster) {
            const funded = []
            for (const [pathName, childIndex] of [['receive', 0], ['change', 1]]) {
                const node = resolveChainNode(manager, childIndex)
                if (!node) continue
                const candidates = []
                for (let i = 0; i < SCAN_DEPTH; i++) {
                    candidates.push({ pathName, addressIndex: i, ...deriveChainAddress(node, i, 'bitcoincash') })
                }
                const lists = await Promise.all(candidates.map(async (c) => {
                    try {
                        return await cluster.request('blockchain.address.listunspent', c.address, 'include_tokens')
                    } catch (err) {
                        if (/Invalid token filtering option/i.test(err?.message ?? '')) {
                            return cluster.request('blockchain.address.listunspent', c.address, true)
                        }
                        return null
                    }
                }))
                for (const [i, raw] of lists.entries()) {
                    if (!raw) continue
                    const arr = Array.isArray(raw) ? raw : (raw.outputs ?? raw.unspent ?? [])
                    for (const u of arr) {
                        if (u.token || !(u.value > 0)) continue
                        funded.push({ ...u, pathName, addressIndex: candidates[i].addressIndex, address: candidates[i].address })
                    }
                }
            }
            return funded
        }

        /* The @wizardconnect core disconnects the relay whenever the tab is
           HIDDEN (its own visibilitychange handler) — which kills the sign
           request mid-publish exactly when the user switches to the wallet
           tab to approve, and drops the wallet's signed response on arrival
           ("No pending request for sequence"). Block the core's visibility
           handlers while a session is live: our capture-phase listener runs
           before their bubble-phase ones regardless of registration order,
           and stopImmediatePropagation prevents them entirely. Nothing else
           in this app listens to visibilitychange. */
        const blockRelayVisibilityHandler = (event) => {
            event.stopImmediatePropagation()
        }
        watch(wc.state, (state) => {
            if (state === 'connecting' || state === 'connected') {
                document.addEventListener('visibilitychange', blockRelayVisibilityHandler, true)
            } else {
                document.removeEventListener('visibilitychange', blockRelayVisibilityHandler, true)
            }
        })

        onBeforeUnmount(() => {
            document.removeEventListener('visibilitychange', blockRelayVisibilityHandler, true)
        })

        /* When the wallet becomes ready, show the address we will pay from. */
        watch([wc.manager, wc.state], async ([manager, state]) => {
            if (state !== 'connected' || !manager) {
                return
            }
            try {
                /* Log path NAMES only (never keys) — one line, for diagnosis
                   of wallets that name their paths non-canonically. */
                console.log('[wizardconnect] session paths:', (manager.getSessionPaths() || []).map((p) => p.name).join(', ') || '(none)')
                const cluster = await getCluster('mainnet')
                const funded = await scanFundedUtxos(manager, cluster)
                if (funded.length) {
                    payFromAddress.value = funded[0].address
                } else {
                    console.warn('[wizardconnect] no funded addresses on the shared chains yet')
                }
            } catch (err) {
                /* Non-fatal: the address resolves again on send. */
                console.warn('[wizardconnect] address preview failed', err)
            }
        })

        function copyUri() {
            if (!wc.uri.value) {
                return
            }

            const done = () => {
                copiedUri.value = true

                clearTimeout(copiedUriTimer)

                copiedUriTimer = setTimeout(() => {
                    copiedUri.value = false
                }, 1600)
            }

            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(wc.uri.value).then(done).catch(done)
            } else {
                done()
            }
        }

        async function pay() {
            localError.value = ''
            txid.value = ''
            busy.value = true

            try {
                const manager = wc.manager.value
                if (!manager || !manager.hasPath(0)) {
                    throw new Error('Wallet xpubs are not available yet — reconnect the wallet.')
                }

                const amountSats = parseBchToSats(amount.value)
                /* NB: this local must NOT be named `recipient` — the name is
                   taken by the v-model ref, and the old
                   `const recipient = await parseRecipientAddress(recipient.value…)`
                   shadowed it and read itself during initialization
                   (TDZ: “Cannot access 'o' before initialization” in prod). */
                const recipientInfo = await parseRecipientAddress(recipient.value.trim())
                const cluster = await getCluster('mainnet')

                /* Scan BOTH shared chains for funded plain-BCH addresses:
                   wallets rotate their deposit/change addresses, so the funds
                   may sit at any index (Paytaca/Cashonize both do). The shared
                   xpubs let the dapp derive them all, and inputPaths carries
                   each input's own chain + address index so the wallet signs
                   every input with its matching key. */
                const funded = await scanFundedUtxos(manager, cluster)
                if (funded.length === 0) {
                    throw new Error('No BCH UTXOs found on the connected wallet\u2019s shared chains (mainnet).')
                }
                payFromAddress.value = funded[0].address

                /* Two-pass fee: estimate with an assumed shape, then with the
                   real input/output counts. */
                let feeSats = await fetchFeeSats(cluster, 2, 2)
                let covered = selectCoins(funded, amountSats + feeSats)
                if (covered.chosen.length === 0) {
                    throw new Error('No BCH UTXOs found on the connected wallet\u2019s shared chains (mainnet).')
                }
                feeSats = await fetchFeeSats(cluster, covered.chosen.length, 2)
                covered = selectCoins(funded, amountSats + feeSats)
                if (covered.sum < amountSats + feeSats) {
                    throw new Error('Not enough BCH in the connected wallet for this amount + fee.')
                }

                const sourceOutputs = await fetchSourceOutputs(cluster, covered.chosen)

                /* Change goes back to the wallet's change chain (child 1). */
                const changeNode = resolveChainNode(manager, 1)
                if (!changeNode) {
                    throw new Error('Wallet change-path data is unavailable — reconnect the wallet.')
                }
                const changeAddr = deriveChainAddress(changeNode, nextChange, 'bitcoincash')
                const built = buildPaymentTransaction({
                    sourceOutputs,
                    recipientLockingBytecode: recipientInfo.lockingBytecode,
                    changeLockingBytecode: changeAddr.lockingBytecode,
                    amountSats,
                    feeSats,
                })

                feeDisplay.value = `${Number(feeSats) / 1e8} BCH`

                /* DEBUG: the funded set, so a failed broadcast can be diffed
                   against the chain offline. (The unsigned-tx-hex log lives
                   AFTER the signRequest declaration — reading it before would
                   be another self-referential TDZ.) */
                console.log('[wizardconnect] funded UTXOs:', JSON.stringify(funded.map((u) => ({ pathName: u.pathName, addressIndex: u.addressIndex, txid: u.tx_hash, pos: u.tx_pos, sats: u.value }))))
                const signRequest = {
                    transaction: {
                        /* Relay wire form: the tx as HEX + relay-shaped
                           source outputs (tagged bytes, tagged bigints). */
                        transaction: transactionToHex(
                            built.transaction.inputs,
                            built.transaction.outputs,
                            built.transaction.version,
                            built.transaction.locktime,
                        ),
                        sourceOutputs: sourceOutputs.map(sourceOutputToWire),
                        broadcast: true,
                        userPrompt: 'Nito Cash — send BCH',
                    },
                    /* inputPaths[i] = [position of input i in the tx,
                       path name, address index] — the position must be
                       per-entry (0, 1, 2, …) (Cashonize's unique-index
                       refine), and each entry carries ITS input's own chain
                       + address index (funds may sit on any scanned
                       address, and rotated wallets keep them off index 0). */
                    inputPaths: covered.chosen.map((u, idx) => [idx, u.pathName, u.addressIndex]),
                }
                console.log('[wizardconnect] unsigned tx hex:', signRequest.transaction.transaction)

                let response
                try {
                    response = await manager.signTransaction(signRequest)
                } catch (err) {
                    /* Transient publish race: the relay can drop/reconnect
                       around a visibility change. One retry with a fresh
                       sequence (Cashonize simply prompts again). */
                    if (!/Failed to publish|closed by us/i.test(err?.message ?? '')) {
                        throw err
                    }
                    console.warn('[wizardconnect] sign request publish raced the relay — retrying once')
                    await new Promise((r) => setTimeout(r, 2500))
                    response = await manager.signTransaction(signRequest)
                }

                /* DEBUG: the wallet's signed tx — decode/diff offline when a
                   broadcast is rejected by network rules. */
                console.log('[wizardconnect] signed tx hash:', response.signedTransactionHash)
                console.log('[wizardconnect] signed tx hex:', response.signedTransaction)
                /* Prefer the wallet's own hash; compute it from the signed
                   tx hex when the wallet answers the bare protocol response
                   ({ signedTransaction } only). Same bytes ⇒ same txid. */
                txid.value = response.signedTransactionHash ??
                    (response.signedTransaction ? signedTxidFromHex(response.signedTransaction) : undefined)
                if (built.change > 0n) {
                    nextChange += 1
                }
            } catch (err) {
                console.warn('[wizardconnect] payment failed', err)
                localError.value = err.message || String(err)
            } finally {
                busy.value = false
            }
        }

        return {
            ...wc,
            recipient,
            amount,
            busy,
            error: localError,
            txid,
            feeDisplay,
            payFromAddress,
            copiedUri,
            copyUri,
            pay,
        }
    },
    methods: {
        /**
         * Close (WizardConnect modal): end the session and emit to parent.
         */
        close() {
            /* End the WC session (setup binding), then let the parent unmount. */
            if (this.disconnect) {
                this.disconnect()
            }

            /* Emit to parent. */
            this.$emit('close-wizard-connect')
        },

        /**
         * Connect the injected EIP-1193 provider (MetaMask). Shares the
         * session store with the Settings surface — one connection.
         * Rejections surface INLINE (this popup's error slot).
         */
        async connectMetaMask() {
            /* No store = nothing to connect through (defensive; the row is
               disabled when not installed anyway). */
            if (!this.$store) {
                return
            }

            this.mmError = null
            this.mmBusy = true

            try {
                await this.$store.dispatch('metamask/connect')
            } catch (err) {
                console.error('MetaMask connect failed', err)

                this.mmError = `MetaMask connection failed — ${err.message || 'the request was rejected'}`
            } finally {
                this.mmBusy = false
            }
        },

        /** Forget the MetaMask session (app-side; see the store module). */
        disconnectMetaMask() {
            if (!this.$store) {
                return
            }

            this.$store.dispatch('metamask/disconnect')
        },

        /**
         * Connect the LEDGER hardware wallet (BCH). Shares the session
         * store with Settings — one connection. Rejections surface INLINE
         * (this popup's error slot).
         */
        async connectLedger() {
            if (!this.$store) {
                return
            }

            this.hwError = null
            this.hwBusy = true

            try {
                await this.$store.dispatch('ledger/connect')
            } catch (err) {
                console.error('Ledger connect failed', err)

                this.hwError = `Ledger connection failed — ${err.message || 'the request was rejected'}`
            } finally {
                this.hwBusy = false
            }
        },

        /** Forget the Ledger session (closes the transport; see the store). */
        disconnectLedger() {
            if (!this.$store) {
                return
            }

            this.$store.dispatch('ledger/disconnect')
        },
    },
    data() {
        return {
            /* The MetaMask connector row's LOCAL busy/error state (the
               session itself lives in the metamask store module). */
            mmBusy: false,
            mmError: null,

            /* The Ledger connector row's LOCAL busy/error state (the
               session lives in the ledger store module). */
            hwBusy: false,
            hwError: null,
        }
    },
    computed: {
        /* Network-aware (audit 2026-12-14): chaingraph.cash serves BOTH
           networks — the chipnet explorer lives at chipnet.chaingraph.cash
           (the table in networks.js; the Transaction popup's pattern).
           NULL-SAFE store-less (the unit mounts). */
        explorerUrl() {
            const net = this.$store?.getters?.['profile/getNetwork'] || 'mainnet'
            return `${getNetwork(net).explorerTx}${this.txid}`
        },

        /* The shared MetaMask session (store/modules/metamask.js).
           NULL-SAFE: the component must render in store-less contexts
           (standalone unit mounts) — the row simply reports not-installed
           then. */
        mmInstalled() {
            return this.$store?.state?.metamask?.installed ?? false
        },
        mmConnected() {
            return this.$store?.state?.metamask?.connected ?? false
        },
        mmAddress() {
            return this.$store?.state?.metamask?.address ?? null
        },
        mmChainId() {
            return this.$store?.state?.metamask?.chainId ?? null
        },
        mmBalance() {
            return this.$store?.state?.metamask?.balance ?? null
        },
        mmChainLabel() {
            return chainName(this.mmChainId)
        },
        mmShortAddress() {
            return shortAddress(this.mmAddress)
        },

        /* The shared Ledger (BCH) session (store/modules/ledger.js).
           NULL-SAFE: the row simply reports not-supported in store-less
           contexts (standalone unit mounts). */
        hwSupported() {
            return this.$store?.state?.ledger?.supported ?? false
        },
        hwConnected() {
            return this.$store?.state?.ledger?.connected ?? false
        },
        hwAddress() {
            return this.$store?.state?.ledger?.address ?? null
        },
        hwBalance() {
            return this.$store?.state?.ledger?.balance ?? null
        },
        hwShortAddress() {
            const address = this.hwAddress

            if (!address) return null

            return address.slice(0, 16) + '…' + address.slice(-6)
        },
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): every .wc-* rule is now utilities on the
 * template above (theme tokens throughout, so the sheet follows light/dark;
 * the M3 filled button, outlined fields and icon-button state layers).
 * The ONLY remaining CSS is the Vue <Transition> class pair — Vue applies
 * these dynamically, so they cannot be template utilities; built with
 * @apply per the Tailwind-only order. The wc-pulse keyframes live in the
 * --animate-wc-pulse motion token (tailwind.css @theme).
 */
.wc-fade-enter-active,
.wc-fade-leave-active {
    @apply transition-opacity duration-[220ms] ease-[ease];
}

.wc-fade-enter-from,
.wc-fade-leave-to {
    @apply opacity-0;
}
</style>
