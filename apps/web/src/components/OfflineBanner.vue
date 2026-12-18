<template>
    <!-- THE OFFLINE BANNER (owner feature, 2026-12-17): whenever the device
         has no network (navigator.onLine) OR a live balance fetch failed and
         the Dashboard is serving the persisted last-known snapshot, this
         strip clearly states the wallet is CURRENTLY OFFLINE. It sits OUTSIDE
         the scroll wrapper (App.vue's flex column) so it stays visible on
         every route while shown. M3 error role (bg-warning / text-warning-fg);
         Tailwind utilities only — no scoped CSS. -->
    <div v-if="isOffline" role="status" aria-live="polite"
        class="shrink-0 w-full px-4 pt-[10px] pb-[10px] bg-warning text-warning-fg text-center select-none">
        <p class="text-[13px] leading-[18px] font-bold tracking-[0.8px] uppercase">Currently Offline!</p>
        <p class="mt-[2px] text-[11px] leading-[14px] font-medium opacity-90">Showing your most recent balances</p>
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapState } from 'vuex'

export default {
    name: 'OfflineBanner',

    data: () => ({
        /* Device connectivity — seeded from navigator.onLine in created()
           and kept live by the window online/offline events below (jsdom
           reports online; the flag is component state, never persisted). */
        onLine: true,
    }),

    computed: {
        ...mapState({
            /* TRUE while the Dashboard serves the persisted last-known
               snapshot (a live balance fetch failed). */
            stale: (state) => state.offline.stale,
        }),

        /* Visible when the device is offline OR stale (snapshot) figures
           are being served — either way the displayed balances are NOT live. */
        isOffline() {
            return !this.onLine || this.stale
        },
    },

    created: function () {
        /* Seed connectivity (navigator.onLine is correct at boot; the
           window events below keep it live mid-session). */
        this.onLine = (typeof navigator !== 'undefined')
            ? (navigator.onLine !== false)
            : true
    },

    mounted: function () {
        window.addEventListener('online', this.cameOnline)
        window.addEventListener('offline', this.wentOffline)
    },

    beforeUnmount: function () {
        window.removeEventListener('online', this.cameOnline)
        window.removeEventListener('offline', this.wentOffline)
    },

    methods: {
        cameOnline() {
            this.onLine = true
        },

        wentOffline() {
            this.onLine = false
        },
    },
}
</script>
