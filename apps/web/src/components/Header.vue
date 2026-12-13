<template>
    <!-- M3 center-aligned TOP APP BAR (m3.material.io/components/app-bars):
         translucent surface + blur, 65px tall (the Modal slot calc depends
         on it), icon buttons with the 8%/12% state layers, the title in
         title-large type. NO divider hairline (M3 bars separate by surface
         tint alone). All styling is Tailwind utilities. -->
    <header class="relative flex items-center w-full h-[65px] shrink-0 bg-header-bg backdrop-blur-[14px] backdrop-saturate-150">
        <button
            v-if="!secondary"
            @click="loadDashboard"
            aria-label="Back"
            class="ml-[8px] flex items-center justify-center w-[48px] h-[48px] rounded-full text-fg transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12 [&_svg]:fill-current">
            <svgicon icon="back" width="24" height="24" :fill="false" :original="true"></svgicon>
        </button>

        <span class="absolute inset-x-0 text-center pointer-events-none text-fg text-[22px] leading-[28px] font-normal">
            {{label}}
        </span>

        <!-- END-side action cluster (M3 top app bar): Help (when the page
             offers it) + Close (secondary flows) + the SETTINGS GEAR —
             reachable from EVERY page (the 2026-12-13 owner ruling; before
             this the gear lived ONLY on the Dashboard's inline header, where
             it was also invisible in dark mode). The gear hides on /settings
             itself (no self-navigation) and REQUIRES text-fg + fill-current:
             the compiled cog carries NO embedded fills, so without them its
             paths render BLACK and vanish on the dark surface (the live-user
             report this exact pattern fixes). -->
        <div class="absolute right-[8px] flex items-center">
            <button
                v-if="help"
                @click="showHelp = true"
                aria-label="Help"
                class="flex items-center justify-center w-[48px] h-[48px] rounded-full text-fg transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12">
                <svg width="18" height="18" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="9" cy="9" r="8" stroke="currentColor" stroke-width="2" />
                    <path fill="currentColor" d="M8 8h2v5H8z" />
                    <circle cx="9" cy="6" r="1" fill="currentColor" />
                </svg>
            </button>

            <Help v-if="help" :active="showHelp" v-on:close-help="showHelp = false" />

            <button
                v-if="secondary"
                @click="goBack"
                aria-label="Close"
                class="flex items-center justify-center w-[48px] h-[48px] rounded-full text-fg transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12">
                <svg width="15" height="15" xmlns="http://www.w3.org/2000/svg">
                    <path
                        d="M6.279 7.339L.53 1.59a.75.75 0 111.06-1.06L7.34 6.277 13.087.53a.75.75 0 011.06 1.06L8.4 7.34l5.75
                        5.75a.75.75 0 11-1.06 1.06L7.34 8.4l-5.75 5.75a.75.75 0 01-1.061-1.06l5.75-5.75z"
                        fill="currentColor"
                        fill-rule="nonzero" />
                </svg>
            </button>

            <!-- `$route` is null-guarded: the header-help spec mounts the
                 real Header with NO router mock (pre-existing contract). -->
            <button
                v-if="$route && $route.path !== '/settings'"
                @click="loadSettings"
                aria-label="Settings"
                class="flex items-center justify-center w-[48px] h-[48px] rounded-full text-fg transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:bg-fg/8 active:bg-fg/12 [&_svg]:fill-current">
                <svgicon icon="cog" width="22" height="22" :fill="false" :original="true"></svgicon>
            </button>
        </div>
    </header>
</template>

<script>
/* Import the Help popup. NOTE: imported by DIRECT PATH (not the
   '@/components' index): the index imports THIS component (via Modal), so
   an index import creates a module-init cycle in the PRODUCTION bundle —
   Header evaluates before the index reaches the Help export, Help
   resolves to undefined there, and the popup silently never renders
   (the unit suite's init order masked it; empirically isolated against
   the built bundle). */
import Help from './popups/Help.vue'

/* Import icons. */
import '@/compiled-icons/back'
import '@/compiled-icons/cog'

export default {
    components: {
        Help,
    },
    props: {
        label: String,
        help: Boolean,
        secondary: Boolean,
    },
    data: () => {
        return {
            showHelp: false
        }
    },
    methods: {
        goBack() {
            // FIXME: Use the current state to determine close target.
            this.$router.back()
        },

        loadDashboard() {
            // FIXME: Use the current state to determine close target.
            /* ABSOLUTE path is REQUIRED: vue-router resolves a bare
               relative path by REPLACING the last segment, so from
               `/wallets/nito-cash` the old `'dashboard'` became
               `/wallets/dashboard` — which matches `/wallets/:walletId?`
               as a wallet id and falls back to the default wallet, making
               this back button look dead. */
            this.$router.replace('/dashboard')
        },

        loadSettings() {
            /* ABSOLUTE path, same rule as loadDashboard above (a bare
               'settings' from /wallets/nito-cash would resolve to
               /wallets/settings). */
            this.$router.push('/settings')
        },
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the scoped CSS is GONE — the translucent
 * bar, the icon-button state layers, the center-aligned title and the
 * currentColor icon tinting all live as Tailwind utilities on the template
 * above. Height stays 65px (Modal's slot calc(100% - 65px) depends on it);
 * the hairline divider is dropped per M3 (surface tint separates the bar).
 */
</style>
