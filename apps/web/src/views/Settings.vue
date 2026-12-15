<template>
    <main>
        <Warning
            :class="{ active: showWarning }"
            v-on:confirm="destroy"
            v-on:cancel="showWarning = false"
        >
            <h5 class="text-[24px] leading-[32px] font-normal text-fg mb-[16px]">Destroy wallet?</h5>

            <p class="text-[14px] leading-[20px] tracking-[0.25px] text-fg-muted">
                Your transaction history will be cleared. If you have not backed up, you will permanently lose the tokens in your wallet.
            </p>
        </Warning>

        <SeedVault
            :active="showExport"
            v-on:close-seed-vault="showExport = false"
        />

        <!-- Passkey assistant: save / restore the SeedVault phrase with a
             passkey (WebAuthn PRF-encrypted). -->
        <Passkey
            :active="showPasskey"
            v-on:close-passkey="showPasskey = false"
        />

        <Modal :label="$t('settings-view.title')" secondary>
            <Tabs :tabs="tabs" :tab="tab" v-on:tab-change="updateTab" />

            <div class="settings flex-1 flex flex-col">
                <section class="flex-1 px-[20px] py-[28px]" v-if="tab === 'Basic'">
                    <label>{{ $t('settings.language') }}</label>

                    <!-- THE LANGUAGE SELECTOR — LIVE (makeover ruling 4): rides the profile
                         module's existing `l` key + setLocale mutation (the seam the
                         original devs built but never wired). The i18n plugin is
                         legacy-mode; App.vue re-applies the persisted locale at boot. -->
                    <Dropdown
                        :value="languageName"
                        :flag="languageFlag"
                        :items="languages"
                        @select="changeLanguage" />

                    <label>{{ $t('settings.currency') }}</label>

                    <!-- FIXME: `countries[0]` assumes the wrong index for (default) country. -->
                    <Dropdown
                        :flag="cc.code(fiatCurrency).countries[0]"
                        :value="cc.code(fiatCurrency).currency"
                        :items="currencies"
                        @select="changeCurrency" />

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>{{ $t('settings.dark-mode') }}</span>
                        <span>
                            <Toggle :on="darkMode" @toggle="toggleDarkMode" />
                        </span>
                    </label>

                    <p>{{ $t('settings.dark-mode-desc') }}</p>

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>{{ $t('settings.notifications') }}</span>
                        <span>
                            <Toggle :disabled="disabledNotifications" :on="showNotifications" @toggle="toggleNotifications" />
                        </span>
                    </label>

                    <p v-if="disabledNotifications">{{ $t('settings.notifications-blocked') }}</p>
                    <p v-else>{{ $t('settings.notifications-desc') }}</p>

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>{{ $t('settings.chipnet') }}</span>
                        <span>
                            <Toggle :on="isChipnet" @toggle="toggleNetwork" />
                        </span>
                    </label>

                    <p class="text-[13px] leading-[18px] text-fg-muted">Experimental test network for development — claim free coins from the <a href="https://chipnet.bch.ninja" target="_blank" rel="noopener noreferrer" class="underline text-primary">Chipnet faucet</a>. Your wallet reloads when you switch.</p>

                    <hr class="block w-[calc(100%+40px)] h-px mt-[20px] mb-[20px] -ml-[20px] bg-hr" />
                </section>

                <div v-if="tab === 'Wallet'">
                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon class="w-[110px] text-center shrink-0" icon="vault" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>BACK UP WITH SEEDVAULT</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    You can backup this wallet by exporting its SeedVault — the wallet's BIP39 recovery
                                    phrase. It can be imported into any BIP39-compatible wallet.
                                </p>

                            </div>
                        </article>

                        <Button
                            @click.native="backup"
                            label="Create SeedVault" />
                    </section>

                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="alarm" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>PASSKEY ASSISTANT</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    Save the wallet's recovery phrase to a passkey. The phrase is encrypted
                                    with a key derived from your passkey (WebAuthn PRF extension) — the key
                                    never leaves your authenticator and nothing is sent to a server.
                                </p>
                            </div>
                        </article>

                        <Button
                            @click.native="showPasskey = true"
                            label="Open Passkey assistant" />
                    </section>

                    <!-- THE CAULDRON AUTO-SWAP (LEG 2 of the BCH abstraction,
                         owner-ruled 2026-12-12): incoming BCH auto-swaps into
                         PUSD by default. The disable is for ADVANCED USERS
                         ONLY — the flag rides the profile flags (`f.as`:
                         DEFAULT ON; only `false` disables). -->
                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="flame" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>AUTO-SWAP INCOMING BCH INTO PUSD</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    By default, every incoming BCH payment is automatically
                                    swapped into ParyonUSD (PUSD) through the Cauldron DEX —
                                    the wallet holds the stablecoin, not BCH. Disabling this
                                    is for ADVANCED USERS ONLY.
                                    (Coming with the Cauldron integration.)
                                </p>
                            </div>
                        </article>

                        <Toggle :on="autoSwapOn" @toggle="toggleAutoSwap" />
                    </section>

                    <!-- THE DEX TOGGLES (owner ruling, revised 2026-12-15:
                         BOTH providers ON BY DEFAULT — the user may switch
                         EITHER one OFF; the choice is theirs). Both are
                         Bitcoin Cash L1 decentralized exchanges running the
                         same on-chain covenant protocol (byte-identical,
                         proven). The toggles persist in the profile flags
                         (`f.dxOn = { cauldron, guanaco }`) and govern the
                         LIVE auto-swap engine's rail choice (the static
                         preference dispatch: Cauldron first, Guanaco when
                         Cauldron is toggled off, both-OFF = disabled). -->
                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="vault" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>SWAP PROVIDERS (DEX)</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    Both providers are on by default — switch either one
                                    off if you don't want it touching your auto-swaps;
                                    the choice is yours. Both are Bitcoin Cash L1
                                    decentralized exchanges running the same on-chain
                                    covenant protocol. The toggles apply when the
                                    auto-swap engine goes live; manual swaps work at
                                    either DEX today.
                                </p>
                            </div>
                        </article>

                        <div class="flex flex-col gap-[10px]">
                            <div v-for="dex of dexOptions" :key="dex.id"
                                class="dex-row rounded-[12px] border px-[14px] py-[10px]"
                                :class="dexEnabled(dex.id) ? 'border-primary/60 bg-primary/8' : 'border-input-border bg-box-bg'">
                                <div class="flex items-center justify-between gap-[10px]">
                                    <div class="flex-1">
                                        <div class="text-[14px] leading-[20px] font-semibold" :class="dexEnabled(dex.id) ? 'text-primary' : 'text-fg'">
                                            {{dex.label}}
                                            <span class="text-[11px] font-medium text-fg-muted">(on by default)</span>
                                        </div>
                                        <div class="mt-[2px] text-[12px] leading-[16px] text-fg-muted">
                                            {{dex.blurb}}
                                            <a :href="dex.url" target="_blank" rel="noopener noreferrer" class="underline text-primary">{{dex.host}}</a>
                                        </div>
                                    </div>
                                    <Toggle :on="dexEnabled(dex.id)" @toggle="toggleDex(dex.id)" />
                                </div>
                            </div>
                        </div>

                        <p class="text-[11px] leading-[15px] mt-[8px] text-fg-muted">
                            With both off, auto-swaps stay paused — your BCH stays BCH.
                        </p>
                    </section>

                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="carnival" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>CONNECT A DIFFERENT WALLET</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    Connect an existing wallet to this app using its BIP39 seed phrase
                                    (12–24 words). Connecting REPLACES the wallet currently in this app —
                                    back it up first.
                                </p>

                            </div>
                        </article>

                        <Button
                            @click.native="$router.push('restore')"
                            label="Connect with Seed Phrase" />
                    </section>

                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="vault" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>CONNECT METAMASK (ETHEREUM)</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    Connect the MetaMask browser extension to hold and send Ethereum (ETH)
                                    alongside your BCH. Your keys stay in MetaMask — this app never sees
                                    your seed or your private keys.
                                </p>

                                <p v-if="mmConnected" class="mm-status mt-[8px] text-[12px] leading-[18px] text-fg">
                                    {{ mmChainName }} · {{ mmShortAddress }} · {{ mmBalance }} ETH
                                </p>

                                <p v-else-if="!mmInstalled" class="mm-status mt-[8px] text-[12px] leading-[18px] text-warning-text">
                                    MetaMask was not detected in this browser.
                                </p>
                            </div>
                        </article>

                        <Button
                            v-if="!mmConnected"
                            :disabled="!mmInstalled"
                            @click.native="connectMetamask"
                            label="Connect MetaMask" />

                        <Button
                            v-else
                            secondary
                            @click.native="disconnectMetamask"
                            label="Disconnect MetaMask" />
                    </section>

                    <!-- LEDGER (BCH) — the hardware wallet (store/modules/ledger.js).
                         Same listing contract as MetaMask; the panel adds the
                         hardware-only extras: VERIFY ON DEVICE (the anti-exfil
                         receive confirmation) + the on-device send flow. -->
                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon icon="vault" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>CONNECT LEDGER (BCH)</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    Connect a Ledger hardware wallet to hold and send Bitcoin Cash.
                                    Your keys NEVER leave the device — this app only reads the
                                    address and submits transactions the device signs.
                                    Requires the "Bitcoin Cash" app on the device (chipnet:
                                    "Bitcoin Cash Test"), with Ledger Live closed.
                                </p>

                                <p v-if="lgConnected" class="lg-status mt-[8px] text-[12px] leading-[18px] text-fg break-all">
                                    {{ lgAddress }} · {{ lgBalance }} BCH
                                </p>

                                <!-- The account's CashToken holdings — READ-ONLY: the device app
                                     cannot sign token transactions (the token rows state it plainly). -->
                                <template v-if="lgConnected && lgTokens.length">
                                    <div
                                        v-for="token in lgTokens"
                                        :key="token.category"
                                        class="lg-token text-[12px] leading-[18px] text-fg break-all"
                                        :title="token.category">
                                        {{ shortCategory(token.category) }} · {{ formatTokenAmount(token.amount) }} ({{ token.utxoCount }} UTXO{{ token.utxoCount === 1 ? '' : 's' }})
                                    </div>

                                    <p class="lg-token-note mt-[8px] text-[12px] leading-[18px] text-fg-muted">
                                        Token sends from a Ledger are not supported yet — the Ledger
                                        "Bitcoin Cash" app refuses token transactions, so tokens received
                                        here accrue safely and cannot be spent from the device. Plain BCH
                                        sends never touch token UTXOs (spending a token input without
                                        re-emitting it would burn the tokens).
                                    </p>
                                </template>

                                <p v-else-if="!lgSupported" class="lg-status mt-[8px] text-[12px] leading-[18px] text-warning-text">
                                    This browser has no hardware-wallet transport (WebHID/WebUSB) — use a Chromium browser on desktop.
                                </p>
                            </div>
                        </article>

                        <Button
                            v-if="!lgConnected"
                            :disabled="!lgSupported"
                            @click.native="connectLedger"
                            label="Connect Ledger" />

                        <template v-else>
                            <div class="flex gap-[10px]">
                                <Button
                                    @click.native="verifyLedgerOnDevice"
                                    label="Verify on Device" />

                                <Button
                                    secondary
                                    @click.native="disconnectLedger"
                                    label="Disconnect Ledger" />
                            </div>

                            <!-- The on-device SEND panel (plain BCH v1). -->
                            <div class="mt-[18px] flex flex-col gap-[8px]">
                                <label for="lg-recipient" class="mb-0">Recipient (CashAddress)</label>
                                <input id="lg-recipient" v-model="lgRecipient" spellcheck="false" placeholder="bitcoincash:q…" class="input-base text-[13px]" />

                                <label for="lg-amount" class="mb-0">Amount (BCH)</label>
                                <input id="lg-amount" v-model="lgAmount" inputmode="decimal" placeholder="0.0001" class="input-base text-[13px]" />

                                <Button
                                    :disabled="lgSending || !lgRecipient || !lgAmount"
                                    @click.native="sendFromLedger"
                                    :label="lgSending ? 'Check your device…' : 'Send via Ledger'" />

                                <p v-if="lgError" class="lg-error text-[12px] leading-[18px] text-warning-text">{{ lgError }}</p>
                                <p v-else-if="lgTxid" class="lg-txid text-[12px] leading-[18px] text-success break-all">
                                    Sent ✓ {{ lgTxid }}
                                </p>
                            </div>
                        </template>
                    </section>

                    <Footer tooltip>
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon class="w-[110px] text-center shrink-0" icon="alarm" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6 class="text-warning-text">BURN YOUR WALLET</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    You can destroy this wallet, but you will lose access to your tokens and transaction history.
                                    <br />
                                    Be sure to back up your wallet before proceeding, otherwise your tokens will be unrecoverable.
                                </p>
                            </div>
                        </article>

                        <Button
                            @click.native="showWarning = true"
                            warning
                            label="Destroy this wallet" />
                    </Footer>
                </div>
            </div>
        </Modal>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import modules. */
import cc from 'currency-codes'

/* Import components. */
import { Button, Dropdown, Footer, Modal, Passkey, SeedVault, Tabs, Toggle, Warning } from '@/components'

/* Import the pure Ethereum display helpers (chain/address formatting). */
import { chainName, shortAddress } from '@/lib/ethereum.js'
import { shortCategory } from '@/lib/hardware/types.js'

/* The app's own BCH-amount parse edge (the Ledger send panel reuses it). */
import { parseBchToSats } from '@/lib/bch/external-wallet'

/* Import icons. */
import '@/compiled-icons/alarm'
import '@/compiled-icons/vault'

export default {
    components: {
        Button,
        Dropdown,
        Footer,
        Modal,
        Passkey,
        SeedVault,
        Tabs,
        Toggle,
        Warning,
    },
    data: () => {
        return {
            cc: null,
            // darkMode: null,
            fiatCurrency: null,
            showNotifications: null,

            tab: 'Basic',
            tabs: ['Basic', 'Wallet'],
            showWarning: false,
            showExport: false,
            showPasskey: false,
            disabledNotifications: null,

            /* The available UI languages (makeover ruling 4): the values are
               the i18n message keys ('en' — NOT 'en-US'; the plugin registers
               the en-US file under 'en'), the labels are each language's own
               endonym, and the flags ride the existing Dropdown asset set. */
            languages: [
                { value: 'en', label: 'English', flag: 'United States' },
                { value: 'de', label: 'Deutsch', flag: 'Germany' },
                { value: 'fr', label: 'Français', flag: 'France' },
                { value: 'zh-CN', label: '简体中文', flag: 'China' },
                { value: 'zh-HK', label: '繁體中文', flag: 'Hong Kong' },
            ],

            /* The Ledger panel's LOCAL flow state (the session itself lives
               in the ledger store module). */
            lgRecipient: '',
            lgAmount: '',
            lgSending: false,
            lgError: null,
            lgTxid: null,
        }
    },
    computed: {
        ...mapGetters([
            'getDarkMode',
        ]),

        ...mapGetters('profile', [
            'getFiatCurrency',
            'getFlags',
            'getNetwork',
        ]),

        /* The ACTIVE UI language (the i18n plugin's locale — legacy mode
           keeps this.$i18n.locale a writable string). */
        activeLanguage() {
            return (this.$i18n && this.$i18n.locale) || 'en'
        },

        /* The Dropdown renders a label + flag pair. */
        languageName() {
            return (this.languages.find((l) => l.value === this.activeLanguage) || this.languages[0]).label
        },
        languageFlag() {
            return (this.languages.find((l) => l.value === this.activeLanguage) || this.languages[0]).flag
        },

        /* Whether the active network is Chipnet (testnet). */
        isChipnet() {
            return this.getNetwork === 'chipnet'
        },

        /* MetaMask (EIP-1193) session state — see store/modules/metamask.js. */
        ...mapState({
            mmInstalled: (state) => state.metamask.installed,
            mmConnected: (state) => state.metamask.connected,
            mmAddress: (state) => state.metamask.address,
            mmChainId: (state) => state.metamask.chainId,
            mmBalance: (state) => state.metamask.balance,
        }),

        /* Display composers for the connected-account status line. */
        mmChainName() {
            return chainName(this.mmChainId)
        },

        mmShortAddress() {
            return shortAddress(this.mmAddress)
        },

        /* The shared Ledger (BCH) session (store/modules/ledger.js).
           NULL-SAFE: the panel reports not-supported in store-less
           contexts (standalone unit mounts). */
        lgSupported() {
            return this.$store?.state?.ledger?.supported ?? false
        },
        lgConnected() {
            return this.$store?.state?.ledger?.connected ?? false
        },
        lgAddress() {
            return this.$store?.state?.ledger?.address ?? null
        },
        lgBalance() {
            return this.$store?.state?.ledger?.balance ?? null
        },

        lgTokens() {
            return this.$store?.state?.ledger?.tokens ?? []
        },

        darkMode() {
            console.log('HOW DO WE HANDLE DARK MODE??')

            if (this.getDarkMode) {
                document.body.classList.add('dark')
            } else {
                document.body.classList.remove('dark')
            }

            return this.getDarkMode
        },

        /* The Cauldron auto-swap flag (LEG 2 of the BCH abstraction):
           DEFAULT ON — only `f.as === false` disables (the cauldron store's
           canAutoSwap getter reads the same rule). */
        autoSwapOn() {
            const flags = this.getFlags

            return !flags || flags.as !== false
        },

        /* The two swap providers (the manual-swap links render inline). */
        dexOptions() {
            return [
                {
                    id: 'cauldron',
                    label: 'Cauldron',
                    blurb: 'PUSD pools on BCH — the router-built swap path — ',
                    url: 'https://cauldron.quest',
                    host: 'cauldron.quest',
                },
                {
                    id: 'guanaco',
                    label: 'Guanaco',
                    blurb: 'PUSD pools on BCH — the client-side swap path (same covenant, built in-wallet) — ',
                    url: 'https://guanaco.fi',
                    host: 'guanaco.fi',
                },
            ]
        },

        currencies() {
            /* Initialize currencies. */
            // FIXME: Be sure to set the (default) country id, for currencies with
            //        multiple countries.
            // console.log('Decoded country list', cc.code('EUR'))
            const currencies = this.getCurrencies({
                'USD': 16, // United States Of America (The)
                'EUR': 6, // European Union
                'GBP': 3, // United Kingdom Of Great Britain And Northern Ireland (The)
                'INR': 1, // India
                'AUD': 0, // Malaysia
                'CAD': 0, // Canada
                'SGD': 0, // Singapore
                'CHF': 1, // Switzerland
                'MYR': 0, // Malaysia
                'JPY': 0, // Japan
                'CNY': 0, // China
            })
            // console.log('CURRENCIES', currencies)
            // $: currencies = getCurrencies($marketData.rates)

            return currencies
        },
    },
    methods: {
        /* Switch the UI language (makeover ruling 4): the i18n locale flips
           live (legacy mode re-renders every $t binding) and the choice
           persists through the profile module's `l` key (App.vue re-applies
           it on every boot). */
        changeLanguage(item) {
            if (!item || !item.value || item.value === this.activeLanguage) return

            this.$i18n.locale = item.value
            this.$store.commit('profile/setLocale', item.value)
        },

        /* The grouped-integer display for a token amount (BigInt —
           toLocaleString on the BigInt itself, locale-grouped). */
        formatTokenAmount(amount) {
            return BigInt(amount).toLocaleString('en-US')
        },

        shortCategory,

        ...mapActions([
            'displayError',
            'displayNotification',
        ]),

        ...mapActions('pool', [
            'resetPool',
        ]),

        ...mapActions('profile', [
            'destroyProfile',
            'initProfile',
            'updateCurrency',
            'updateNetwork',
        ]),

        ...mapActions('wallets', [
            'destroyWallet',
        ]),

        /**
         * Connect MetaMask. Rejections (the user declined the prompt, the
         * extension is locked, …) surface through displayError.
         */
        async connectMetamask() {
            try {
                const address = await this.$store.dispatch('metamask/connect')

                this.displayNotification(`MetaMask connected — ${shortAddress(address)}`)
            } catch (err) {
                console.error('MetaMask connect failed', err)

                this.displayError(`MetaMask connection failed — ${err.message || 'the request was rejected'}`)
            }
        },

        /**
         * Disconnect MetaMask (app-side; the extension keeps its own
         * permission record — see the store module for details).
         */
        disconnectMetamask() {
            this.$store.dispatch('metamask/disconnect')

            this.displayNotification('MetaMask disconnected')
        },

        /**
         * Connect the LEDGER hardware wallet (BCH). Rejections (no
         * device, the wrong app open, Ledger Live holding the device)
         * surface through displayError.
         */
        async connectLedger() {
            try {
                const address = await this.$store.dispatch('ledger/connect')

                this.displayNotification(`Ledger connected — ${address.slice(0, 16)}…`)
            } catch (err) {
                console.error('Ledger connect failed', err)

                this.displayError(`Ledger connection failed — ${err.message || 'the request was rejected'}`)
            }
        },

        /**
         * Disconnect the Ledger (closes the transport — see the store
         * module).
         */
        disconnectLedger() {
            this.$store.dispatch('ledger/disconnect')

            this.displayNotification('Ledger disconnected')
        },

        /**
         * Verify the connected account ON DEVICE — the user compares the
         * device's screen (the anti-exfil confirmation for receiving).
         */
        async verifyLedgerOnDevice() {
            try {
                await this.$store.dispatch('ledger/verifyOnDevice')

                this.displayNotification('Address verified on the device')
            } catch (err) {
                console.error('Ledger verify failed', err)

                this.displayError(`Ledger verification failed — ${err.message}`)
            }
        },

        /**
         * Send plain BCH from the Ledger account: build → sign ON DEVICE →
         * broadcast via Fulcrum (store/modules/ledger.js sendBch).
         */
        async sendFromLedger() {
            this.lgError = null
            this.lgTxid = null
            this.lgSending = true

            try {
                /* The app's own BCH-amount edge (up to 8 decimals). */
                const amountSatoshis = parseBchToSats(this.lgAmount)
                const result = await this.$store.dispatch('ledger/sendBch', {
                    toAddress: this.lgRecipient.trim(),
                    amountSatoshis,
                })

                this.lgTxid = result.txid
                this.displayNotification(`Sent via Ledger — ${result.txid.slice(0, 14)}…`)

                /* Follow the fee with a balance refresh. */
                this.$store.dispatch('ledger/refreshBalance')
            } catch (err) {
                console.error('Ledger send failed', err)

                this.lgError = err.message || 'the send failed'
            } finally {
                this.lgSending = false
            }
        },

        getCurrencies(_rates) {
            // console.log('GET CURRENCIES', _rates)

            if (!_rates) {
                return []
            }

            const result = Object.keys(_rates).map((item) => {
                /* Retrieve currency details. */
                const currencyData = cc.code(item)

                // console.log('GET ID', item, _rates[item])

                /* Set flag id. */
                const flagId = _rates[item]

                return {
                    label: currencyData.currency,
                    flag: currencyData.countries[flagId],
                    value: item
                }
            })

            result.sort((a, b) => (a.label > b.label ? 1 : -1))

            return result
        },

        /**
         * Change Currency
         *
         * NOTE: The Dropdown emits the full (item) object — `{ label, flag,
         *       value }` (`value` is the currency code) — via its `select`
         *       event (the previous `:onSelect` attr was never functional:
         *       the Dropdown never notified its parent).
         */
        changeCurrency(_item) {
            console.log('CHANGE CURRENCY', _item) // eslint-disable-line no-console

            /* Retrieve (selected) currency code. */
            const currency = _item && _item.value ? _item.value : _item

            /* Persist the (selected) fiat currency (market prices + balance
               displays switch to it). */
            this.updateCurrency(currency)

            /* Update (local) display value. */
            this.fiatCurrency = currency

            /* Notify user. */
            this.displayNotification('Currency updated to ' + currency)
        },

        /**
         * Toggle Notifications
         *
         * Persisted in the profile flags (`f.bn`). Enabling requests the
         * (browser) Notification permission first (browsers require a user
         * gesture); the (browser) notification itself is spawned from the
         * blockchain openConn incoming-payment handler.
         */
        async toggleNotifications(_enabled) {
            /* Validate (browser) support. */
            if (typeof Notification === 'undefined') {
                return this.displayError('Notifications are not supported by this browser.')
            }

            /* Request permission (required by browsers on first enable). */
            if (_enabled && Notification.permission === 'default') {
                const permission = await Notification.requestPermission()

                if (permission !== 'granted') {
                    return this.displayError('Notifications permission was not granted.')
                }
            }

            /* Validate (still) permitted. */
            if (_enabled && Notification.permission === 'denied') {
                return this.displayError('Notifications are blocked by your browser. Enable them in the browser settings.')
            }

            /* Retrieve (current) flags. */
            const flags = this.getFlags || {}

            /* Persist the (new) flags (preserving the other flags). */
            this.$store.commit('profile/setFlags', {
                ...flags,
                bn: _enabled,
            })

            /* Update (local) display state. */
            this.showNotifications = _enabled
        },

        /**
         * Toggle Auto-Swap (LEG 2 of the BCH abstraction, owner order
         * 2026-12-12)
         *
         * Persisted in the profile flags (`f.as`). DEFAULT ON — only
         * `false` disables (the cauldron store's canAutoSwap getter reads
         * the same rule). The engine flag flipped LIVE after the T-D
         * acceptance passed (2026-12-15) — this preference now governs
         * the live auto-swaps (mainnet-only, PUSD-only).
         */
        toggleAutoSwap(_enabled) {
            /* Retrieve (current) flags. */
            const flags = this.getFlags || {}

            /* Persist the (new) flags (preserving the other flags). */
            this.$store.commit('profile/setFlags', {
                ...flags,
                as: _enabled,
            })

            /* Notify the user. */
            this.displayNotification(
                _enabled
                    ? 'Auto-swap ON — incoming BCH converts to PUSD'
                    : 'Auto-swap OFF — incoming BCH stays BCH (advanced users only)')
        },

        /**
         * The DEX toggle state (owner ruling, revised 2026-12-15: BOTH
         * providers ON BY DEFAULT; the user may switch either OFF).
         *
         * Persisted in the profile flags (`f.dxOn = { cauldron, guanaco }`)
         * alongside the auto-swap flag. A missing key = ENABLED — only an
         * explicit `false` disables (the `as` flag's idiom).
         */
        dexEnabled(_dexId) {
            const flags = this.getFlags
            const on = flags && flags.dxOn

            return !(on && on[_dexId] === false)
        },

        /**
         * Toggle a DEX provider ON/OFF (the per-provider kill-switch —
         * the user's choice, honored by the auto-swap legs).
         */
        toggleDex(_dexId) {
            /* Retrieve (current) flags + the provider map. */
            const flags = this.getFlags || {}
            const current = flags.dxOn || {}
            const next = current[_dexId] === false ? true : false

            /* Persist the (new) flags (preserving the other flags). The
               provider map is written EXPLICITLY (both keys) so the
               stored state is always legible; a missing key still reads
               as ENABLED (the `as` flag's idiom). */
            this.$store.commit('profile/setFlags', {
                ...flags,
                dxOn: {
                    cauldron: current.cauldron !== false,
                    guanaco: current.guanaco !== false,
                    [_dexId]: next,
                },
            })

            /* Notify the user. */
            const name = _dexId === 'guanaco' ? 'Guanaco' : 'Cauldron'
            this.displayNotification(
                next
                    ? `${name} enabled`
                    : `${name} switched off — your choice`)
        },

        /**
         * Toggle Dark Mode
         *
         * NOTE: The flag is persisted in the profile flags (`f.dm`) and read
         *       by the (global) `getDarkMode` getter, whose change the
         *       `darkMode` computed applies to `document.body.classList`.
         */
        toggleDarkMode(_isDark) {
            /* Retrieve (current) flags. */
            const flags = this.getFlags || {}

            /* Persist the (new) flags (preserving the other flags, eg. `ut`). */
            this.$store.commit('profile/setFlags', {
                ...flags,
                dm: _isDark,
            })
        },

        /**
         * Toggle Network (Mainnet <-> Chipnet)
         *
         * Persist the newly-selected network, then reload the app so that ALL
         * wallet views re-derive their (network-prefixed) addresses, balances
         * and history against the active network.
         */
        toggleNetwork(_isChipnet) {
            /* Set the (new) network id. */
            const network = _isChipnet ? 'chipnet' : 'mainnet'

            /* Persist the (new) network. */
            this.updateNetwork(network)

            /* Notify the user. */
            this.displayNotification(
                `Switched to ${network === 'chipnet' ? 'Chipnet (testnet)' : 'Mainnet'} — reloading…`)

            /* Reload the app (to apply the network across all wallet views). */
            setTimeout(() => window.location.reload(), 800)
        },

        /**
         * Update Tab
         */
        updateTab(_tab) {
            /* Update tab. */
            this.tab = _tab
        },

        async backup() {
            /* Open the SeedVault popup (displays the wallet's BIP39
               recovery phrase). */
            this.showExport = true
        },

        async destroy() {
            try {
                /* Request (total) profile destruction. */
                this.destroyProfile()

                /* Request (total) wallet destruction. */
                this.destroyWallet()

                /* Request (total) shielded-pool destruction (the runtime
                   notes, the public leaves AND the persisted ciphertext). */
                this.resetPool()

                /* Set flag. */
                this.showWarning = false

                /* Display notification. */
                this.displayNotification('Wallet has been destroyed')

                /* Re-initialize profile. */
                setTimeout(() => {
                    this.initProfile()
                }, 1000)

                /* Load setup. */
                setTimeout(() => {
                    this.$router.replace('setup')
                }, 3000)
            } catch (err) {
                console.error(err) // eslint-disable-line no-console

                /* Display error. */
                this.displayError(err.message ? err.message.split(';')[0] : err)

                /* GlitchTip alert. */
                throw new Error(err)
            }
        },

    },
    created: function () {
        /* Initialize currency codes. */
        this.cc = cc

        /* Notifications: disabled when the (browser) Notification API is
           unavailable or blocked. */
        this.disabledNotifications = (typeof Notification === 'undefined') ||
            Notification.permission === 'denied'

        // FIXME: Add Vuex for state management.
        console.log('DARK MODE', this.getDarkMode)

        /* Reflect the persisted (fiat) currency selection. */
        this.fiatCurrency = this.getFiatCurrency

        /* Reflect the persisted profile flag (`f.bn`). */
        this.showNotifications = !!(this.getFlags && this.getFlags.bn)
    },
    mounted: function () {
        //
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the sections, full-bleed outlineVariant
 * dividers, the icon-row articles (M3 list items), the inline-toggle rows
 * and the Warning dialog slot (headline-small + body-medium) are template
 * utilities; h6 keeps the global M3 overline base (the `.dark` h6 sites
 * drop the obsolete modifier). No scoped CSS remains.
 */
</style>
