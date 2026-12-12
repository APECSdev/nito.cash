<template>
    <!-- The M3 shell: full-bleed on phone/tablet, a centered elevated
         "app frame" on desktop (lg). All styling is Tailwind utilities; the
         design tokens live in src/assets/tailwind.css (@layer base). -->
    <div
        class="app relative w-full h-full mx-auto max-w-[var(--max-width)] max-h-[var(--max-height)] bg-bg text-fg text-[14px] leading-[20px] select-none [-webkit-overflow-scrolling:touch] lg:rounded-[28px] lg:border lg:border-solid lg:border-frame-border lg:shadow-[0_40px_90px_-24px_rgba(2,8,24,0.65)]"
        :class="[{ dark: isDarkMode },
            isConcierge
                ? 'flex flex-col overflow-hidden'
                : 'overflow-x-hidden overflow-y-auto']"
    >
        <Notification />
        <router-view />
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters } from 'vuex'

/* Import components. */
import { Notification } from '@/components'

export default {
    components: {
        Notification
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
               three-leg BCH abstraction's gate sync. A pure local
               no-op while the engine flag is code-disabled (the
               mainnet-acceptance flip). */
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

        /* Initialize application. */
        this.init()
    },
}
</script>
