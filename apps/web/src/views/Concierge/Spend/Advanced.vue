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

        <Modal :label="$t('concierge-spend-advanced-view.title')" secondary>
            <Tabs :tabs="tabs" :tab="tab" v-on:tab-change="updateTab" />

            <div class="settings flex-1 flex flex-col">
                <section class="flex-1 px-[20px] py-[28px]" v-if="tab === 'Active'">
                    <label>Language</label>

                    <p class="text-[13px] leading-[18px] text-fg-muted">Visual theme optimised for night time use</p>

                    <hr />


                    <hr />
                </section>

                <div v-if="tab === 'Locked'">
                    <section class="flex-1 px-[20px] py-[28px]">
                        <article class="flex pt-[12px] pr-[15px] pb-[24px]">
                            <svgicon class="w-[110px] text-center shrink-0" icon="vault" width="54" height="54" :fill="false" :original="true"></svgicon>

                            <div class="pl-[28px]">
                                <h6>MANAGE YOUR SPENDABLES</h6>
                                <p class="text-[12px] leading-[18px] text-fg-muted">
                                    You can unlock spendables that have been previously locked.
                                    Their value will then be added back to your total balance; which you can then freely spend.
                                </p>

                            </div>
                        </article>

                        <Button
                            @click.native="showWarning = true"
                            warning
                            label="Unlock this Spendable" />
                        <Button
                            @click.native="ledgerConnect"
                            label="Ledger Connect" />
                        <!-- <Button
                            @click.native="backup"
                            label="Create SeedVault" /> -->
                    </section>

                </div>
            </div>
        </Modal>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters } from 'vuex'

/* Import components. */
// import { Button, Dropdown, Footer, Modal, Tabs, Toggle, Warning } from '@/components'
import { Button, Modal, Tabs, Warning } from '@/components'

/* Import icons. */
import '@/compiled-icons/alarm'
import '@/compiled-icons/vault'

// FOR DEVELOPMENT PURPOSES ONLY
/* The Ledger debug button now rides the FULL hardware integration
   (src/lib/hardware/) — the same adapter the connect surfaces use
   (WebHID-first transport, the cashaddr format, the in-flight guards).
   This REPLACES the ad-hoc LedgerTransport.create() + main-entry SDK call
   (the static @ledgerhq imports are GONE — the SDK now ships only in the
   lazy ledger-* chunk, out of the main bundle). */
import { makeWallet, ledgerAccountPath } from '@/lib/hardware/index.js'

export default {
    components: {
        Button,
        // Dropdown,
        // Footer,
        Modal,
        Tabs,
        // Toggle,
        Warning,
    },
    data: () => {
        return {
            cc: null,
            // darkMode: null,
            fiatCurrency: null,
            showNotifications: null,

            tab: 'Active',
            tabs: ['Active', 'Locked'],
            showWarning: false,
            showExport: false,
            disabledNotifications: null,
        }
    },
    computed: {
        ...mapGetters([
            'getDarkMode',
        ]),

    },
    methods: {
        ...mapActions([
            'displayError',
            'displayNotification',
        ]),

        destroy() {

        },

        /**
         * Update Tab
         */
        updateTab(_tab) {
            /* Update tab. */
            this.tab = _tab
        },

        ledgerConnect() {
            const getBtcAddress = async () => {
                const wallet = makeWallet('ledger')
                const account = await wallet.getAddress(ledgerAccountPath('mainnet'))

                /* One-shot debug probe: close the transport after the read
                   (the connect surfaces keep the session open; this button
                   only logs the address). */
                await wallet.disconnect()

                // const second = await wallet.getAddress(ledgerAccountPath('mainnet', 1))

                return account.address
            }

            getBtcAddress().then(addr => console.log('ADDRESS', addr))

        },

    },
    created: function () {

    },
    mounted: function () {
        //
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): mirrors the Settings.vue conversion —
 * sections, dividers, the icon-row article and the Warning slot are
 * template utilities; no scoped CSS remains.
 */
</style>
