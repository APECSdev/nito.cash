<template>
    <div>
        <Header :label="$t('history-view.title')" />

        <Tabs :tabs="tabs" :tab="tab" v-on:tab-change="updateTab" />

        <main class="group/main flex-1 flex-col px-[20px] py-0 h-[calc(100vh-var(--header-height)-var(--tabs-height))] overflow-y-auto [-webkit-overflow-scrolling:touch] before:absolute before:top-[185px] before:left-[35px] before:content-[''] before:w-[2px] before:h-[calc(100vh-165px)] before:bg-list-bg [@media(device-width:375px)_and_(device-height:667px)_and_(orientation:portrait)]:h-[calc(667px-var(--header-height)-var(--tabs-height)-var(--iphone-height-fix))] [@media(device-width:414px)_and_(device-height:736px)_and_(orientation:portrait)]:h-[calc(736px-var(--header-height)-var(--tabs-height)-var(--iphone-height-fix))] [@media(device-width:375px)_and_(device-height:812px)_and_(orientation:portrait)]:h-[calc(736px-var(--header-height)-var(--tabs-height)-var(--iphone-height-fix))] [@media(device-width:414px)_and_(device-height:896px)_and_(orientation:portrait)]:h-[calc(736px-var(--header-height)-var(--tabs-height)-var(--iphone-height-fix))] [@media(device-width:768px)_and_(device-height:1024px)_and_(orientation:portrait)]:h-[calc(736px-var(--header-height)-var(--tabs-height)-var(--ipad-height-fix))]"
            :class="isEmpty || loading ? 'text-center pt-[150px] text-[14px] before:hidden' : 'before:block'">
            <Transaction
                :txHash="selectedHash"
                :tx="selected"
                :active="showDetails"
                v-on:close-details="showDetails = false" />

            <!-- Loading state: a long history takes many quorum round-trips;
                 WITHOUT this the empty-state copy below was shown during the
                 whole load (reported as "History does not show anything"). -->
            <p v-if="loading">
                Loading history…
            </p>

            <p v-else-if="isEmpty">
                You haven’t {{ tab === 'Sent' ? 'sent' : 'made' }} any transactions yet
            </p>

            <div v-for="tx of items" :key="tx.id">
                <div class="date block text-center text-[11px] leading-[16px] tracking-[0.5px] font-medium uppercase text-fg-muted mt-[26px] mb-[15px]" v-if="tx.day">{{ formatDate(tx.day, 'short') }}</div>

                <div class="item group relative block cursor-pointer pt-[6px] pr-0 pb-0 pl-[48px] before:content-[''] before:absolute before:top-0 before:left-0 before:w-[32px] before:h-[32px] before:rounded-full"
                    @click="openDetails(tx.hash)"
                    :class="[{ incoming: tx.incoming, pending: !tx.persistence },
                        tx.incoming ? 'before:bg-trinary' : (!tx.persistence ? 'before:bg-pending' : 'before:bg-secondary')]"
                >
                    <svg width="14" height="8" xmlns="http://www.w3.org/2000/svg"
                        class="absolute z-[2] top-[11px] left-[9px] [&_path]:fill-primary-fg"
                        :class="tx.incoming ? 'rotate-180' : ''">
                        <path d="M7.055 0L14 6.459l-1.563 1.453-5.382-5.006L1.563 8 0 6.547z" />
                    </svg>

                    <svg width="18" height="18" xmlns="http://www.w3.org/2000/svg"
                        class="absolute z-[2] top-[7px] left-[7px] [&_path]:fill-primary-fg"
                        :class="!tx.persistence ? 'block' : 'hidden'">
                        <path d="M8 5a1 1 0 112 0v3h2a1 1 0 110 2H9a1 1 0 01-1-1V5z" />
                        <path
                            fill-rule="evenodd"
                            clip-rule="evenodd"
                            d="M18 9A9 9 0 110 9a9 9 0 0118 0zm-2 0A7 7 0 112 9a7 7 0 0114 0z" />
                    </svg>

                    <h5 class="text-[14px] leading-[20px] tracking-[0.1px] font-medium text-fg mt-[9px] ml-[4px]">{{ tx.persistence ? (tx.incoming ? 'Received' : 'Sent') : (tx.incoming ? 'Receiving' : 'Sending') }}</h5>

                    <article class="relative bg-list-bg rounded-[16px] pt-[17px] pr-[10px] pb-[13px] pl-[16px] mb-[17px] transition-shadow duration-200 ease-[cubic-bezier(0.2,0,0,1)] group-hover:shadow-[0_4px_30px_rgba(0,0,0,0.25)]">
                        <strong class="flex mb-[13px] font-medium">
                            <em class="not-italic text-[20px] leading-[28px] font-medium text-fg">{{tx.value.rounded}}</em>
                            <span class="text-[11px] leading-[11px] ml-[3px] text-fg-muted">{{tx.value.unit}}</span>
                        </strong>

                        <small class="text-[11px] leading-[16px] text-fg-muted">{{tx.value.fiat}}</small>

                        <!-- Fulcrum provides NO timestamp for unconfirmed
                             (mempool) transactions; render nothing rather
                             than a bogus "12:00:00 AM" (epoch). -->
                        <time class="text-[11px] leading-[16px] absolute top-[14px] right-[15px] font-medium opacity-40 text-fg-muted" v-if="tx.timestamp">{{ formatDate(tx.timestamp, 'time') }}</time>
                    </article>
                </div>
            </div>
        </main>
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters } from 'vuex'

/* Import modules. */
import { v4 as uuid } from 'uuid'

/* Import components. */
import { Header, Tabs, Transaction } from '@/components'

export default {
    components: {
        Header,
        Tabs,
        Transaction,
    },
    data: () => {
        return {
            addresses: [],
            history: [],
            historyItems: [],
            marketPrice: null,

            selectedHash: null,
            showDetails: false,
            loading: true,
            tab: 'All',
            tabs: ['All', 'Sent', 'Received'],
        }
    },
    computed: {
        ...mapGetters('utils', [
            'getFormattedValue',
            'getUUID',
        ]),

        ...mapGetters('blockchain', [
            'getTicker',
        ]),

        ...mapGetters('profile', [
            'getFiatCurrency',
        ]),

        ...mapGetters('wallets', [
            'getHistory',
        ]),

        /* Returns history items. */
        items() {
            /* Return items (from history). */
            // return this.setItems()
            return this.historyItems
        },

        /* Returns selected transaction (from history). */
        selected() {
            /* Return selected (item). */
            return this.items.find((item) => item.hash === this.selectedHash)
        },

        /* TRUE only once the load has FINISHED with no items — the
           empty-state copy must not flash while history is still loading. */
        isEmpty() {
            return !this.loading && this.items.length === 0
        },
    },
    methods: {
        ...mapActions([
            'displayError',
            'displayNotification',
        ]),

        /**
         * Update Tab
         */
        updateTab(_tab) {
            /* Update tab. */
            this.tab = _tab

            /* Set items. */
            this.setItems()
        },

        /**
         * Open Details
         */
        openDetails(_hash) {
            /* Set selected hash. */
            this.selectedHash = _hash

            /* Set (details) display flag. */
            this.showDetails = true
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

        /**
         * Set Items
         */
        setItems() {
            console.log('SET ITEMS', this.history)

            /* Initialize history items. */
            this.historyItems = []

            /* Initialize filtered. */
            const filtered =
                this.tab === 'All'
                    ? this.history.filter((item) => item.hash)
                    : this.history.filter((item) =>
                        item.hash && (
                            (this.tab === 'Sent' && !item.incoming) || (this.tab === 'Received' && item.incoming)
                        )
                    )

            /* Sort filtered. NOTE: unconfirmed txs have NO timestamp (null);
               bare subtraction produces NaN and an implementation-defined
               order — treat null as +Infinity so pending items sort FIRST
               (they are the most recent activity). */
            filtered.sort((a, b) => (b.timestamp || Infinity) - (a.timestamp || Infinity))

            /* Initialize current day. */
            let currentDay = null

            /* Return filtered (transactions). */
            return filtered.map(item => {
                /* Initialize transaction day (null for unconfirmed txs —
                   no timestamp — so no date header is rendered for them). */
                const txDay = item.timestamp
                    ? item.timestamp - (item.timestamp % (24 * 60 * 60))
                    : null

                /* Sets the (display) day (null if already set for the "current" day). */
                const day = txDay !== currentDay ? txDay : null

                /* Saves the current (displayed) day (on the UI). */
                currentDay = txDay

                /* Set history id. */
                // const historyId = this.getUUID
                const historyId = uuid()
                // console.log('HISTORY ID', historyId)

                /* Format history item. */
                const historyItem = Object.assign(
                    {},
                    item,
                    {
                        id: historyId,
                        day,
                        value: this.getFormattedValue(item.value, this.marketPrice, 'USD')
                    }
                )
                console.log('HISTORY ITEM', historyItem)

                /* Return history item. */
                // return historyItem
                this.historyItems.push(historyItem)
            })
        },
    },
    created: async function () {
        /* Retrieve the market price (the fiat column is calculated against
           it; on failure the formatted fiat gracefully degrades to zero). */
        try {
            this.marketPrice = await this.getTicker('BCH', this.getFiatCurrency)
        } catch (err) {
            console.error(err) // eslint-disable-line no-console
        }

        /* Update wallet history. */
        try {
            this.history = await this.getHistory
        } catch (err) {
            /* getHistory no longer throws, but never let a rejected hook
               leave the spinner running forever. */
            console.error('HISTORY: load failed', err) // eslint-disable-line no-console
            this.history = []
        }
        // console.log('HISTORY', this.history)

        /* Set items (the data is already resolved — the old 1s timeout only
           added latency before the list appeared). */
        this.setItems(this.history.slice())

        /* Loading finished (empty OR populated). */
        this.loading = false
    },
    mounted: function () {
        //
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the list item is an M3 list row — the tonal
 * icon chip (secondaryContainer default / tertiaryContainer incoming /
 * surfaceContainerHigh pending) is a before: utility with a fully-
 * conditional background; the card uses the group-hover pattern; the five
 * iOS device-height fixes are arbitrary media variants on <main>. The
 * `date` / `item` / `incoming` / `pending` marker classes are kept. No
 * scoped CSS remains.
 */
</style>
