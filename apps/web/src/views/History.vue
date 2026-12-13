<template>
    <div class="flex flex-col h-full">
        <Header :label="$t('history-view.title')" />

        <Tabs :tabs="tabs" :tab="tab" v-on:tab-change="updateTab" />

        <!-- MAKEOVER 2026-12-15: the pinned M3 navigation bar (App.vue) ends
             the era of viewport-math heights — the root is a fixed-height
             flex column and this main is the flex-1 scroll container (the
             device-pixel iPhone/iPad `h-[calc(...)]` media-query chain is
             GONE). The T4 rebuild replaces the legacy timeline rail + card
             stack with the M3 list grammar: tonal leading-icon chips, flat
             rows, skeleton loaders, and an illustrated empty state. -->
        <main class="group/main relative flex-1 flex-col min-h-0 px-[20px] py-0 overflow-y-auto [-webkit-overflow-scrolling:touch]">
            <Transaction
                :txHash="selectedHash"
                :tx="selected"
                :active="showDetails"
                v-on:close-details="showDetails = false" />

            <!-- Loading state: a long history takes many quorum round-trips;
                 WITHOUT an honest loading affordance the empty-state copy
                 below was shown during the whole load (reported as "History
                 does not show anything"). The T4 rebuild renders M3 skeleton
                 rows (the copy survives as the screen-reader label). -->
            <div v-if="loading" class="pt-[18px] flex flex-col gap-[6px]" aria-label="Loading history…">
                <div v-for="n in 3" :key="n" class="flex items-center gap-[14px] rounded-[16px] px-[6px] py-[10px]" aria-hidden="true">
                    <span class="h-[40px] w-[40px] shrink-0 rounded-full bg-surface-container-high animate-pulse" />
                    <span class="flex-1 flex flex-col gap-[6px] py-[4px]">
                        <span class="block h-[14px] w-[92px] rounded-full bg-surface-container-high animate-pulse" />
                        <span class="block h-[12px] w-[60px] rounded-full bg-surface-container animate-pulse" />
                    </span>
                    <span class="h-[16px] w-[72px] shrink-0 rounded-full bg-surface-container-high animate-pulse" />
                </div>
            </div>

            <!-- Empty state: the honest illustrated zero. -->
            <div v-else-if="isEmpty" class="flex-1 flex flex-col items-center justify-center gap-[14px] pt-[40px] px-[24px] text-center">
                <span class="grid h-[64px] w-[64px] place-items-center rounded-full bg-secondary-container text-on-secondary-container">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 3.5v8.5" />
                        <path d="m8.5 8.5 3.5 3.5 3.5-3.5" />
                        <path d="M4 13.5h4.3l1.6 2.2h4.2l1.6-2.2H20" />
                        <path d="M4 13.5V17a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3.5" />
                    </svg>
                </span>
                <p class="text-[14px] leading-[20px] text-fg-muted max-w-[280px]">
                    You haven’t {{ tab === 'Sent' ? 'sent' : 'made' }} any transactions yet
                </p>
            </div>

            <div v-for="(tx, i) of items" :key="tx.id">
                <div class="date block text-center text-[11px] leading-[16px] tracking-[0.5px] font-medium uppercase text-fg-muted mt-[26px] mb-[10px]" v-if="tx.day">{{ formatDate(tx.day, 'short') }}</div>

                <!-- M3 LIST ROW (T4): the tonal leading-icon chip + flat row
                     replaces the timeline rail + card stack. The marker
                     classes (`item`, `incoming`, `pending`) are kept as state
                     hooks; the entrance stagger rides --animate-rise with a
                     per-row delay (motion-reduce safe). -->
                <div class="item group relative flex w-full items-center gap-[14px] rounded-[16px] px-[6px] py-[10px] cursor-pointer transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-surface-container/70 active:bg-surface-container animate-rise motion-reduce:animate-none"
                    :class="[{ incoming: tx.incoming, pending: !tx.persistence }]"
                    :style="{ animationDelay: (i * 40) + 'ms' }"
                    @click="openDetails(tx.hash)"
                >
                    <!-- Leading icon chip: the shared inline-SVG family
                         (pending = the clock; else the direction arrow,
                         rotated 180° for incoming — the legacy semantic). -->
                    <span class="grid h-[40px] w-[40px] shrink-0 place-items-center rounded-full"
                        :class="tx.incoming
                            ? 'bg-trinary text-trinary-fg'
                            : (!tx.persistence ? 'bg-pending text-fg-muted' : 'bg-secondary text-secondary-fg')">
                        <svg v-if="!tx.persistence" width="20" height="20" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="8.5" />
                            <path d="M12 7.5V12l3.2 2" />
                        </svg>
                        <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none"
                            stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                            :class="tx.incoming ? 'rotate-180' : ''">
                            <path d="M12 20V5" />
                            <path d="m6.5 10 5.5-5 5.5 5" />
                        </svg>
                    </span>

                    <!-- Title + fiat. -->
                    <span class="min-w-0 flex-1 flex flex-col gap-[2px]">
                        <h5 class="text-[14px] leading-[20px] tracking-[0.1px] font-medium text-fg truncate">{{ tx.persistence ? (tx.incoming ? 'Received' : 'Sent') : (tx.incoming ? 'Receiving' : 'Sending') }}</h5>
                        <small class="text-[12px] leading-[16px] text-fg-muted truncate">{{tx.value.fiat}}</small>
                    </span>

                    <!-- Amount + time. -->
                    <span class="shrink-0 flex flex-col items-end gap-[2px]">
                        <strong class="flex items-baseline gap-[3px] font-medium">
                            <em class="not-italic text-[16px] leading-[24px] text-fg">{{tx.value.rounded}}</em>
                            <span class="text-[11px] leading-[16px] text-fg-muted">{{tx.value.unit}}</span>
                        </strong>

                        <!-- Fulcrum provides NO timestamp for unconfirmed
                             (mempool) transactions; render nothing rather
                             than a bogus "12:00:00 AM" (epoch). -->
                        <time class="text-[11px] leading-[16px] font-medium opacity-60 text-fg-muted" v-if="tx.timestamp">{{ formatDate(tx.timestamp, 'time') }}</time>
                    </span>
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
