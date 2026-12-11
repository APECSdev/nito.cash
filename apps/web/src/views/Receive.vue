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

        <!-- USDCx (Aleo) — honest not-yet state: Aleo account support is the
             next Aleo build; USDCx receive lands with it. -->
        <template v-else>
            <div class="flex-1 flex flex-col items-center justify-center gap-[16px] pt-[48px] px-[24px] pb-[40px]">
                <div class="rounded-full bg-secondary text-secondary-fg text-[12px] leading-[16px] font-medium tracking-[0.5px] px-[12px] py-[4px]">
                    COMING SOON
                </div>
                <div class="text-[14px] leading-[20px] font-normal text-fg-muted text-center">
                    USDCx lives on Aleo — receive uses a private Aleo address,
                    which lands with the Aleo account build.
                </div>
            </div>
        </template>
    </Modal>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import components. */
import { Button, Footer, Modal, QR, Tabs } from '@/components'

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
        //
    },
    beforeUnmount() {
        /* Wait 60 seconds, then close the real-time blockchain connection. */
        // setTimeout(() => {
            this.closeConn()
        // }, 60000)
    }
}
</script>


