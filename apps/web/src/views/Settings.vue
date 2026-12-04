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
                    <label>Language</label>

                    <Dropdown value="United States" flag="United States" disabled />

                    <label>Currency</label>

                    <!-- FIXME: `countries[0]` assumes the wrong index for (default) country. -->
                    <Dropdown
                        :flag="cc.code(fiatCurrency).countries[0]"
                        :value="cc.code(fiatCurrency).currency"
                        :items="currencies"
                        @select="changeCurrency" />

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>Dark mode</span>
                        <span>
                            <Toggle :on="darkMode" @toggle="toggleDarkMode" />
                        </span>
                    </label>

                    <p>Visual theme optimised for night time use</p>

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>Notifications</span>
                        <span>
                            <Toggle :disabled="disabledNotifications" :on="showNotifications" @toggle="toggleNotifications" />
                        </span>
                    </label>

                    <p v-if="disabledNotifications">Notifications are blocked by your browser. Enable them in the browser settings and restart Nito Cash.</p>
                    <p v-else>Show new and confirmed payment notifications (also outside the app, while the tab is hidden)</p>

                    <hr class="block w-[calc(100%+40px)] h-px mb-[20px] -ml-[20px] bg-hr" />

                    <label class="inline flex items-center justify-between">
                        <span>Chipnet (testnet)</span>
                        <span>
                            <Toggle :on="isChipnet" @toggle="toggleNetwork" />
                        </span>
                    </label>

                    <p class="text-[13px] leading-[18px] text-fg-muted">Experimental test network for development — claim free coins from the Chipnet faucet. Your wallet reloads when you switch.</p>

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

        darkMode() {
            console.log('HOW DO WE HANDLE DARK MODE??')

            if (this.getDarkMode) {
                document.body.classList.add('dark')
            } else {
                document.body.classList.remove('dark')
            }

            return this.getDarkMode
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
