<template>
    <!-- The M3 shell: full-bleed on phone/tablet, a centered elevated
         "app frame" on desktop (lg). All styling is Tailwind utilities; the
         design tokens live in src/assets/tailwind.css (@layer base).

         PERSISTENT NAVIGATION (makeover 2026-12-15): the shell is now ALWAYS
         a fixed-height flex column — the router-view renders inside a
         flex-1 min-h-0 scroll wrapper (each view keeps managing its own
         internal scrolling exactly as before; the wrapper is the generic
         fallback for content-flow pages) — with the M3 navigation bar pinned
         as the LAST flex child so it NEVER scrolls away. The bar renders ONLY
         on the five top-level destinations (M3 guidance hides it on detail/
         onboarding pages, which keep their Header back affordance). -->
    <div
        class="app relative w-full h-full mx-auto max-w-[var(--max-width)] max-h-[var(--max-height)] bg-bg text-fg text-[14px] leading-[20px] select-none [-webkit-overflow-scrolling:touch] lg:rounded-[28px] lg:border lg:border-solid lg:border-frame-border lg:shadow-[0_40px_90px_-24px_rgba(2,8,24,0.65)]"
        :class="[{ dark: isDarkMode }, 'flex flex-col overflow-hidden']"
    >
        <Notification />
        <OfflineBanner />

        <!-- The page area: `overflow-hidden` on the Concierge hub (its pages
             own fixed-height inner scroll containers — no double scrollbar);
             the generic scroll wrapper everywhere else. THE CONCIERGE BRANCH
             MUST ITSELF BE A FLEX COLUMN: `flex-1` sizes the wrapper inside
             .app, but it does NOT make the wrapper a flex CONTAINER — without
             `flex flex-col` the hub root underneath reverts to block layout,
             grows to its content height, and overflow-hidden CLIPS it (the
             no-scroll bug, caught live on device). -->
        <div :class="isConcierge
                ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
                : 'flex-1 min-h-0 overflow-y-auto [-webkit-overflow-scrolling:touch]'">
            <router-view />
        </div>

        <!-- THE M3 NAVIGATION BAR (m3.material.io/components/navigation-bar):
             surface-container container tint (separation by tint alone — no
             hairline, per M3), 64×32dp active-indicator pills, 24dp icons,
             12px label captions. Template-only: destinations are inline and
             the ACTIVE check reads $route.path directly (no script-side
             state); router-link keeps real anchor semantics (keyboard +
             middle-click) and sets aria-current natively. -->
        <nav v-if="['/dashboard', '/send', '/receive', '/history', '/concierge'].includes($route.path)"
            class="shrink-0 flex items-stretch justify-around h-[76px] pb-[env(safe-area-inset-bottom)] bg-surface-container select-none"
            aria-label="Primary">
            <router-link v-for="dest in [
                    { to: '/dashboard', key: 'dashboard', icon: 'home' },
                    { to: '/receive', key: 'receive', icon: 'inbox' },
                    { to: '/send', key: 'send', icon: 'send' },
                    { to: '/history', key: 'history', icon: 'clock' },
                    { to: '/concierge', key: 'concierge', icon: 'bell' },
                ]"
                :key="dest.to"
                :to="dest.to"
                class="group flex-1 flex flex-col items-center justify-center gap-[3px] transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
                :class="$route.path === dest.to
                    ? 'text-on-secondary-container'
                    : 'text-on-surface-variant hover:text-fg'"
            >
                <!-- The M3 active-indicator pill (secondary-container when
                     active; the neutral 8% state layer on hover otherwise). -->
                <span class="flex items-center justify-center w-[64px] h-[32px] rounded-full transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
                    :class="$route.path === dest.to
                        ? 'bg-secondary-container'
                        : 'bg-transparent group-hover:bg-fg/8 group-active:bg-fg/12'">
                    <!-- THE ICON SET (makeover T1): one consistent inline-SVG
                         family — 24dp grid, 1.8 stroke, currentColor, round
                         caps/joins. Inlined in the template so NO compiled-
                         icons regeneration (JS artifacts) is required. -->
                    <svg v-if="dest.icon === 'home'" width="24" height="24" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                        class="transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
                        :class="$route.path === dest.to ? 'scale-110' : 'scale-100 group-hover:scale-105'">
                        <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
                        <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
                        <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
                        <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
                    </svg>
                    <svg v-else-if="dest.icon === 'inbox'" width="24" height="24" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                        class="transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
                        :class="$route.path === dest.to ? 'scale-110' : 'scale-100 group-hover:scale-105'">
                        <path d="M12 3.5v8.5" />
                        <path d="m8.5 8.5 3.5 3.5 3.5-3.5" />
                        <path d="M4 13.5h4.3l1.6 2.2h4.2l1.6-2.2H20" />
                        <path d="M4 13.5V17a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3.5" />
                    </svg>
                    <svg v-else-if="dest.icon === 'send'" width="24" height="24" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                        class="transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
                        :class="$route.path === dest.to ? 'scale-110' : 'scale-100 group-hover:scale-105'">
                        <path d="M21 3.5 3.5 10.2l6.7 3 3 6.7L21 3.5Z" />
                        <path d="M10.2 13.2 21 3.5" />
                    </svg>
                    <svg v-else-if="dest.icon === 'clock'" width="24" height="24" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                        class="transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
                        :class="$route.path === dest.to ? 'scale-110' : 'scale-100 group-hover:scale-105'">
                        <circle cx="12" cy="12" r="8.5" />
                        <path d="M12 7.5V12l3.2 2" />
                    </svg>
                    <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none"
                        stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                        class="transition-transform duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
                        :class="$route.path === dest.to ? 'scale-110' : 'scale-100 group-hover:scale-105'">
                        <path d="M18 9.5a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5Z" />
                        <path d="M10.3 19.5a2 2 0 0 0 3.4 0" />
                    </svg>
                </span>

                <span class="text-[12px] leading-[16px] font-medium tracking-[0.4px]">{{ $t('nav.' + dest.key) }}</span>
            </router-link>
        </nav>
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters } from 'vuex'

/* Import components. */
import { Notification, OfflineBanner } from '@/components'

export default {
    components: {
        Notification,
        OfflineBanner
    },
    computed: {
        ...mapGetters('wallets', [
            'getReceivingAccounts',
        ]),

        ...mapGetters('profile', [
            'getFlags',
        ]),

        /* Dark-mode state (persisted profile flag `f.dm`). NOTE: the
           `.app.dark` token block below was DEAD until now — the only dark
           handling anywhere was Settings.vue's `darkMode` computed, which
           toggles `document.body` while Settings is mounted (and only while
           it is mounted), so the 38 interior dark tokens never applied to
           the `.app` element. Binding the class here makes the interior
           theme real, and the watcher below keeps the (wallpaper) body
           class in sync app-wide + on every reload. */
        isDarkMode() {
            const flags = this.getFlags

            return !!(flags && flags.dm)
        },

        /* The Concierge hub owns its own inner scroll container; the shell
           must not scroll as well (double scrollbar). The route-scoped flex
           column lets Header + Tabs keep their exact heights and the view's
           <main> take the remainder. */
        isConcierge() {
            return !!(this.$route && this.$route.path === '/concierge')
        },
    },
    watch: {
        isDarkMode: {
            /* Immediate: on (re)load, before any Settings visit. */
            immediate: true,
            handler(_isDark) {
                /* Keep the (wallpaper) body class in sync app-wide. */
                document.body.classList.toggle('dark', _isDark)
            },
        },
    },
    methods: {
        ...mapActions('blockchain', [
            'closeConn',
            'openConn',
        ]),

        ...mapActions('profile', [
            'initProfile',
        ]),

        ...mapActions('wallets', [
            'initWallet',
        ]),

        /**
         * Security Check
         */
        securityCheck() {
            /* Validate security for ALL Nito distributions. */
            // NOTE: ALL distributions persist to localstorage (the legacy
            //       `nito`-target cookie storage was removed 2026-12-11).
            if (process.env.VUE_APP_TARGET === 'nito') {
                /* Validate SSL connection. */
                if (window.location.protocol === 'http:') {
                    /* Set secure URL. */
                    const secureUrl = window.location.href
                        .replace('http', 'https')

                    /* Redirect to secure URL. */
                    window.location.replace(secureUrl)
                }
            }
        },

        /**
         * Initialize (Application)
         */
        init() {
            /* Initialize connection. */
            // NOTE: Open socket connection to the blockchain.
            // this.openConn()
            // setTimeout(() => {
            //     this.closeConn()
            // }, 10000)

            /* Initialize profile. */
            this.initProfile()

            /* Initialize wallet. */
            this.initWallet()

            /* Initialize the MetaMask (EIP-1193) session — provider
               detection + change-event subscriptions. A harmless no-op
               when the extension is not installed. */
            this.$store.dispatch('metamask/init')

            /* Initialize the Ledger (BCH) session — WebHID/WebUSB
               transport-support detection. A harmless no-op when the
               browser has no hardware transport. */
            this.$store.dispatch('ledger/init')

            /* Initialize the Cauldron (DEX engine) session — the
               three-leg BCH abstraction's gate sync. The engine flag
               is LIVE since the T-D acceptance passed (2026-12-15):
               this mirrors the shipped constant + boots the session
               state (the swap history is session-only). */
            this.$store.dispatch('cauldron/initCauldron')

            /* Set locale. */
            // FIXME: We need to do some browser detection here.
            this.$i18n.locale = 'en'

            /* Retrieve application version. */
            // TODO: Display CHANGELOG when new version is detected.
            const appVersion = require('../package.json').version
            console.info('Application version', appVersion) // eslint-disable-line no-console

        },
    },
    created: function () {
        console.log('Initializing Nito Cash...')

        /* Security check. */
        this.securityCheck()

        /* Restore the persisted UI language (Settings → Language; the
           profile module's `l` key — the i18n seam the original devs
           built). Guarded: absent store/keys in tests must no-op. */
        const savedLocale = this.$store?.state?.profile?.l
        if (savedLocale && this.$i18n && ['en', 'de', 'fr', 'zh-CN', 'zh-HK'].includes(savedLocale)) {
            this.$i18n.locale = savedLocale
        }

        /* Initialize application. */
        this.init()
    },
}
</script>
