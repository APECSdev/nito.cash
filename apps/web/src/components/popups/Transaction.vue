<template>
    <Popup :active="active">
        <div v-if="tx">
            <!-- M3 DIALOG: the amount is the headline (headline-small scale),
                 the unit + fiat are supporting captions. The old
                 amber/cyan/pending header BANDS are gone — M3 dialogs keep a
                 plain surface; the `incoming`/`pending` marker classes are
                 kept on the header (state hooks). -->
            <section class="w-full max-w-[calc(var(--max-width)-48px)] animate-slide-in bg-list-bg rounded-[28px] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
                <header class="pt-[28px] px-[24px] text-center text-fg" :class="{ incoming: tx.incoming, pending: !tx.persistence }">
                    <h2 class="flex items-baseline justify-center gap-[4px] font-medium">
                        <strong v-if="tx.persistence" class="text-[28px] leading-[36px] font-medium">You {{ tx.incoming ? 'received' : 'sent' }} {{tx.value.value}}</strong>
                        <strong v-else class="text-[28px] leading-[36px] font-medium">{{ tx.incoming ? 'Receiving' : 'Sending' }} {{tx.value.value}}</strong>

                        <small class="text-[14px] leading-[20px] text-fg-muted">{{tx.value.unit}}</small>
                    </h2>

                    <small class="block mt-[2px] text-[14px] leading-[20px] text-fg-muted">{{tx.value.fiat}}</small>
                </header>

                <article class="p-[24px] select-text bg-list-bg">
                    <div class="block text-[11px] font-semibold opacity-50 mb-[18px]">{{ formatDate(tx.timestamp, 'long') }}</div>

                    <h5 class="text-[14px] font-semibold mt-[10px] mb-[2px]">Transaction Hash</h5>

                    <a class="block text-[16px] font-normal mb-[18px] text-fg-link cursor-pointer hover:text-fg-hover" :href="explorerUrl" target="_blank">
                        {{ tx.hash.slice(0, 10) }} ... {{ tx.hash.slice(-10) }}
                    </a>

                    <div v-if="tx.receiver">
                        <h5 class="text-[14px] font-semibold mt-[10px] mb-[2px]">Recipient</h5>
                        <p class="block text-[16px] font-normal mb-[18px]">{{tx.receiver}}</p>
                    </div>

                    <div v-if="tx.reference">
                        <h5 class="text-[14px] font-semibold mt-[10px] mb-[2px]">Reference</h5>
                        <p class="block text-[16px] font-normal mb-[18px]">{{tx.reference}}</p>
                    </div>

                    <footer class="pt-[10px]">
                        <Button
                            @click.native="close"
                            label="Done" />
                    </footer>
                </article>
            </section>
        </div>
    </Popup>
</template>

<script>
/* Initialize vuex. */
import { mapGetters } from 'vuex'

/* Import popup manager. */
import Popup from './Popup'

/* Import components. */
import { Button } from '@/components'

/* Import the (network-aware) explorer definitions. */
import { getNetwork } from '@/lib/bch/networks.js'

export default {
    components: {
        Button,
        Popup,
    },
    props: {
        active: Boolean,
        txHash: String,
        tx: Object,
    },
    data: () => {
        return {
            //
        }
    },
    computed: {
        ...mapGetters('profile', [
            'getNetwork',
        ]),

        /* Network-aware explorer link (chaingraph.cash per network). */
        explorerUrl() {
            /* Validate (transaction). */
            if (!this.tx) {
                return ''
            }

            /* Return (explorer) url. */
            return getNetwork(this.getNetwork).explorerTx + this.tx.hash
        },
    },
    methods: {
        /**
         * Close (Transaction Details)
         */
        close() {
            /* Emit to parent. */
            this.$emit('close-details')
        },

        /**
         * On (document) Keydown
         */
        onKeydown(evt) {
            /* Capture window event. */
            evt = evt || window.event

            /* Detect `escape` key. */
            if (evt.keyCode === 27) {
                /* Close (transaction details). */
                this.close()
            }
        },

        /**
         * Format Date
         *
         * TODO Consider switching to momentjs.
         */
        formatDate(_time, _type) {
            /* Define date (formatting) options. */
            const options = {
                weekday: 'short',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
            }

            /* Initialize date. */
            const date = new Date(_time * 1000)

            /* Select a (formatting) type. */
            switch (_type) {
                case 'long':
                    return `${date.toLocaleDateString(navigator.language, options)}, ${date.toLocaleTimeString(navigator.language)}`
                case 'short':
                    return date.toLocaleDateString(navigator.language, options)
                default:
                    return date.toLocaleTimeString(navigator.language)
            }
        },
    },
    created: function () {
        /* Setup escape key press.
           NOTE: Added as a LISTENER (removed on unmount) — the previous
           `document.onkeydown =` ASSIGNMENT clobbered (and was clobbered
           by) every other popup's global escape handler. */
        document.addEventListener('keydown', this.onKeydown)
    },
    beforeUnmount() {
        /* Remove (escape) key handler. */
        document.removeEventListener('keydown', this.onKeydown)
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the dialog card, the amount-hero header,
 * the article spacing and the old slideIn entrance (now the shared
 * --animate-slide-in motion token) are template utilities; the
 * `incoming`/`pending` marker classes are kept as state hooks; no scoped
 * CSS remains.
 */
</style>
