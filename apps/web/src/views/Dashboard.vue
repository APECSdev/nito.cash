<template>
    <main class="h-full flex flex-col overflow-y-auto [-webkit-overflow-scrolling:touch]">
        <!-- First-run backup reminder: shows ONCE PER LAUNCH until the
             user has viewed their SeedVault phrase once (profile flag
             `f.bb`). "Not now" dismisses for this session only. -->
        <Backup
            v-if="backupReminder"
            v-on:confirm-backup="onConfirmBackup"
            v-on:deny-backup="onDenyBackup"
        />

        <!-- The REAL backup: the SeedVault phrase display + copy (the same
             popup Settings → Wallet → Create SeedVault opens). -->
        <SeedVault
            :active="showSeedVault"
            v-on:close-seed-vault="onSeedVaultClose"
        />

        <Import
            v-if="showImport"
            v-on:close-import="showImport = false"
        />

        <WizardConnect
            :active="showWizardConnect"
            @close-wizard-connect="showWizardConnect = false"
        />

        <div class="w-full max-w-[680px] w-full mx-auto px-[16px] md:px-[24px] flex-1 flex flex-col">
            <header class="flex items-center justify-between pt-[14px] pb-[6px]">
                <span class="text-[11px] font-medium tracking-[0.5px] uppercase text-fg-muted">Dashboard</span>

                <div class="flex items-center gap-[14px]">
                    <button @click="openWizardConnect" class="cursor-pointer bg-transparent text-[14px] leading-[20px] tracking-[0.1px] font-medium text-primary underline underline-offset-4 hover:text-fg transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)]">
                        Connect
                    </button>
                    <!-- The gear (the app's ONLY Settings entry): text-fg +
                         fill-current are REQUIRED — the compiled cog carries NO
                         embedded fills, so its paths default to BLACK and the
                         button was INVISIBLE in dark mode (live-user report
                         2026-12-13). The Header back-icon pattern. -->
                    <button @click="loadSettings" aria-label="Settings" class="cursor-pointer bg-transparent text-fg hover:opacity-70 transition-opacity [&_svg]:fill-current">
                        <svgicon icon="cog" width="22" height="22" :fill="false" :original="true"></svgicon>
                    </button>
                </div>
            </header>

            <!-- Balance card -->
            <section class="relative overflow-hidden rounded-[28px] mt-[8px] px-[20px] pt-[24px] pb-[20px] md:px-[30px] md:pt-[30px] text-center bg-primary text-primary-fg shadow-[0_3px_4px_rgba(0,0,0,0.15)] animate-rise">
                <!-- the M3 surface-tint glow (decorative) -->
                <div class="absolute -top-[40%] -right-[20%] w-[260px] h-[260px] rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.22)_0%,transparent_70%)] blur-[30px] pointer-events-none" aria-hidden="true"></div>

                <div class="relative text-center">
                    <div class="text-[11px] font-medium tracking-[0.5px] uppercase text-primary-fg/90">Total balance</div>

                    <!-- PRIMARY = the FIAT value (the user's currency, USD by
                         default); SECONDARY = the BCH amount. Requested:
                         "start by showing USD, not sats (but i still want to
                         keep sats, just not the default)". -->
                    <h1 class="relative inline-block mt-[8px] mx-auto text-[44px] md:text-[52px] leading-[40px] font-normal tracking-[-0.25px] text-primary-fg">
                        {{fiatAmount}}
                        <small class="leading-[20px] font-normal text-[16px] absolute top-[2px] left-[calc(100%+4px)]">{{fiatCurrency}}</small>
                    </h1>

                    <h2 class="text-[18px] md:text-[20px] leading-[28px] font-normal text-primary-fg/85">{{bchAmount}}</h2>

                    <div class="w-[186px] h-[3px] mx-auto mt-[12px] mb-[14px] rounded-full bg-primary-fg/25" />

                    <!-- The three wallet tiles ARE the wallet navigation:
                         each opens its wallet view. Balances are REAL:
                         the shielded pool balance, the transparent PUSD,
                         and the transparent BCH holdings (fiat). -->
                    <div class="grid grid-cols-3 gap-[8px]">
                        <button class="stat-tile flex flex-col gap-[2px] rounded-[12px] px-[8px] py-[8px] border border-solid border-primary-fg/15 bg-primary-fg/10 hover:bg-primary-fg/20 transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] text-left" @click="loadWallet('nito-cash')">
                            <small class="text-[11px] leading-[16px] tracking-[0.5px] uppercase font-medium text-primary-fg/95">Nito Wallet</small>
                            <span class="text-[13px] leading-[20px] font-medium text-primary-fg">{{shieldedTile}}</span>
                        </button>
                        <button class="stat-tile flex flex-col gap-[2px] rounded-[12px] px-[8px] py-[8px] border border-solid border-primary-fg/15 bg-primary-fg/10 hover:bg-primary-fg/20 transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] text-left" @click="loadWallet('naked-cash')">
                            <small class="text-[11px] leading-[16px] tracking-[0.5px] uppercase font-medium text-primary-fg/95">Cash Wallet</small>
                            <span class="text-[13px] leading-[20px] font-medium text-primary-fg">{{nakedTile}}</span>
                        </button>
                        <button class="stat-tile flex flex-col gap-[2px] rounded-[12px] px-[8px] py-[8px] border border-solid border-primary-fg/15 bg-primary-fg/10 hover:bg-primary-fg/20 transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] text-left" @click="loadWallet('naked-vault')">
                            <small class="text-[11px] leading-[16px] tracking-[0.5px] uppercase font-medium text-primary-fg/95">My Treasury</small>
                            <span class="text-[13px] leading-[20px] font-medium text-primary-fg">{{walletBalance?.fiat}}</span>
                        </button>
                    </div>
                </div>
            </section>

            <!-- Quick actions -->
            <section class="grid grid-cols-2 gap-[12px] mt-[14px] pb-[18px]">
                <button @click="openWizardConnect" class="col-span-2 flex flex-row items-center gap-[12px] rounded-[16px] p-[14px] bg-secondary-container text-left cursor-pointer transition-[transform,box-shadow] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)] active:scale-[0.99]">
                    <!-- The shared inline-SVG icon family (makeover T1): the
                         link glyph for CONNECT (the emoji era ends). -->
                    <span class="grid h-[36px] w-[36px] shrink-0 place-items-center rounded-full bg-on-secondary-container/10 text-on-secondary-container">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M10.4 13.6a4 4 0 0 1 0-5.7l2.3-2.3a4 4 0 1 1 5.7 5.7l-1.2 1.2" />
                            <path d="M13.6 10.4a4 4 0 0 1 0 5.7l-2.3 2.3a4 4 0 1 1-5.7-5.7l1.2-1.2" />
                        </svg>
                    </span>
                    <span class="flex flex-col items-start gap-[2px]">
                        <span class="tile-label text-[15px] leading-[20px] tracking-[0.1px] font-medium text-on-secondary-container">{{ $t('dashboard.connect') }}</span>
                        <span class="text-[12px] leading-[16px] tracking-[0.4px] text-on-secondary-container/75">WizardConnect | CashConnect | MetaMask | Ledger</span>
                    </span>
                </button>

                <button @click="loadConcierge" class="flex flex-col items-start gap-[2px] rounded-[16px] p-[14px] bg-surface-container-high text-left cursor-pointer transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)] active:scale-[0.99]">
                    <!-- The nav bar's OWN bell + clock glyphs reuse here (one
                         icon language everywhere). -->
                    <span class="grid h-[36px] w-[36px] place-items-center rounded-full bg-primary/10 text-primary">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M18 9.5a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5Z" />
                            <path d="M10.3 19.5a2 2 0 0 0 3.4 0" />
                        </svg>
                    </span>
                    <span class="tile-label text-[15px] leading-[20px] tracking-[0.1px] font-medium text-fg">{{ $t('nav.concierge') }}</span>
                </button>

                <button @click="loadHistory" class="flex flex-col items-start gap-[2px] rounded-[16px] p-[14px] bg-surface-container-high text-left cursor-pointer transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.2,0,0,1)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.3),0_1px_3px_1px_rgba(0,0,0,0.15)] active:scale-[0.99]">
                    <span class="grid h-[36px] w-[36px] place-items-center rounded-full bg-primary/10 text-primary">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="8.5" />
                            <path d="M12 7.5V12l3.2 2" />
                        </svg>
                    </span>
                    <span class="tile-label text-[15px] leading-[20px] tracking-[0.1px] font-medium text-fg">{{ $t('nav.history') }}</span>
                </button>
            </section>
        </div>

        <!-- NO Receive/Send footer here (the owner's ruling, forum 2796/6):
             the PERSISTENT BOTTOM NAV (App.vue) already carries
             Dashboard · Receive · Send · History · Concierge on every
             main view — the footer pair was pure duplication. -->
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import networks (PUSD category lookup — the transparent stablecoin
   balance fetch). */
import { getTokenCategory } from '@/lib/bch/networks'

/* PUSD display units (2 decimals) — every PUSD figure renders through this. */
import { formatPusd } from '@/lib/pusd'

/* Import components. */
import { Backup, Import, SeedVault, WizardConnect } from '@/components'

/* Import icons. */
import '@/compiled-icons/cog'
import '@/compiled-icons/fire'

export default {
    components: {
        Backup,
        Import,
        SeedVault,
        WizardConnect,
    },
    data: () => {
        return {
            backupReminder: false,
            showSeedVault: false,
            showImport: false,
            showWizardConnect: false,
            walletBalance: null,
            nakedPusd: null,
        }
    },
    computed: {
        ...mapState({
            /* Profile */
            masterSeed: state => state.profile.ms,

            /* Offline (module) — the persisted last-known balance snapshot
               (the offline display; written after every live fetch). */
            lastKnownBalances: state => state.offline.bal,

            /* Wallets */
            // accounts: state => state.wallets.a,
        }),

        ...mapGetters('wallets', [
            'getAccounts',
            'getBalance',
            'getTokenBalance',
        ]),

        ...mapGetters('profile', [
            'getFlags',
            'getNetwork',
        ]),

        ...mapGetters('pool', [
            'getShieldedBalance',
        ]),

        /* PRIMARY (big) figure: the FIAT amount. utils/getFormattedValue
           returns `fiat` as "AMOUNT CURRENCY" (e.g. "$0.204 USD"), split
           here so the currency code renders as the small superscript unit
           — the same visual pattern the BCH figure used. */
        fiatAmount() {
            const fiat = this.walletBalance && this.walletBalance.fiat

            return fiat ? fiat.split(' ')[0] : '—'
        },

        /* The fiat currency code (e.g. USD). */
        fiatCurrency() {
            const fiat = this.walletBalance && this.walletBalance.fiat

            return fiat ? fiat.split(' ').slice(1).join(' ') : ''
        },

        /* The SHIELDED PUSD tile (Nito Wallet) — the unspent pool notes,
        formatted in PUSD display units (the same display the Nito Cash
        wallet view uses). */
        shieldedTile() {
            if (this.getShieldedBalance === null) {
                return '—'
            }

            return `${formatPusd(this.getShieldedBalance)} PUSD`
        },

        /* The TRANSPARENT PUSD tile (Naked Cash) — fetched in created()
        (guarded; null while unknown or when the network has no PUSD). */
        nakedTile() {
            return this.nakedPusd === null ? '—' : `${formatPusd(this.nakedPusd)} PUSD`
        },

        /* SECONDARY figure: the BCH amount in its auto-scaled unit
           (sats / bits / mBCH / BCH) — kept visible, just no longer the
           default primary display. */
        bchAmount() {
            if (!this.walletBalance) {
                return '—'
            }

            return `${this.walletBalance.value} ${this.walletBalance.unit}`
        },
    },
    methods: {
        ...mapActions('blockchain', [
            //
        ]),

        /**
         * Open the WizardConnect popup (with diagnostics).
         */
        openWizardConnect() {
            console.log('[wizard] Connect wallet clicked → opening modal')
            this.showWizardConnect = true
        },

        /**
         * Load Settings Screen
         */
        loadSettings() {
            this.$router.push('settings')
        },

        /**
         * Load History Screen
         */
        loadHistory() {
            this.$router.push('history')
        },

        /**
         * Load Concierge Screen
         */
        loadConcierge() {
            this.$router.push('concierge')
        },

        /**
         * Load Wallet View
         *
         * The three stat tiles are the wallet navigation: Nito Cash (the
         * shielded pool), Naked Cash (transparent stablecoins), and the
         * Naked Vault (transparent holdings). Previously NO UI path led
         * to `/wallets/*` — the wallet views were reachable only by URL.
         */
        loadWallet(id) {
            this.$router.push(`/wallets/${id}`)
        },

        /**
         * Confirm Backup (Wallet Backup)
         *
         * "Show my backup" — open the SeedVault popup (the real recovery
         * phrase + copy). The prompt hides for this session; viewing the
         * phrase + pressing Done sets the `f.bb` flag (no more prompts).
         */
        onConfirmBackup() {
            this.backupReminder = false
            this.showSeedVault = true
        },

        /**
         * Deny Backup (Wallet Backup)
         *
         * "Not now" — dismiss for THIS session only; the reminder returns
         * on the next launch (the seed has still never been viewed).
         */
        onDenyBackup() {
            this.backupReminder = false
        },

        /**
         * Close SeedVault
         *
         * The user has now SEEN their recovery phrase — persist `f.bb` so
         * the first-run reminder never shows again.
         */
        onSeedVaultClose() {
            this.showSeedVault = false
            this.$store.commit('profile/setFlags', {
                ...this.getFlags,
                bb: true,
            })
        },
    },
    watch: {
        /* In-session deep links (dashboard → dashboard?connect=1) don't
           re-run created(); watch the query so the modal always opens. */
        '$route.query.connect': function (v) {
            if (v === '1') {
                console.log('[wizard] deep link (?connect=1) → opening modal')
                this.showWizardConnect = true
            }
        },
    },
    created: async function () {
        // FOR DEVELOPMENT PURPOSES ONLY
        console.log('DEBUG: ACCOUNTS', this.getAccounts)

        /* Deep link: /dashboard?connect=1 opens the WizardConnect popup
           (the old /connect route redirects here). */
        if (this.$route.query.connect === '1') {
            console.log('[wizard] deep link (?connect=1) → opening modal')
            this.showWizardConnect = true
        }

        /* Initialize balance display (values). */
        this.walletBalance = {
            value: 0,
            rounded: 0,
            unit: '',
            fiat: 0
        }

        /* THE OFFLINE DISPLAY (2026-12-17): paint the PERSISTED last-known
           figures FIRST — instantly, before any network wait (no staring
           at a zero card while the live fetch is in flight; the owner's
           UX note) — then refresh from the network below, where live
           figures overwrite whatever was painted. Only the ACTIVE
           network's snapshot matches (mainnet and chipnet figures never
           mix). */
        const snapshot = (this.lastKnownBalances && this.lastKnownBalances.net === this.getNetwork)
            ? this.lastKnownBalances
            : null

        if (snapshot && snapshot.walletBalance) {
            this.walletBalance = snapshot.walletBalance
            this.nakedPusd = (snapshot.nakedPusd !== null && snapshot.nakedPusd !== undefined)
                ? snapshot.nakedPusd
                : null
        }

        /* Retrieve current (wallet) balance. NOTE: null pre-setup (no
           accounts yet) — keep the (zero- or snapshot-)initialized display
           object so the template never reads `.value` of null (the judge
           deep-link path lands here before any wallet exists). The fetch
           is GUARDED (the Wallet view's precedent: one failed call must
           not skip the rest of created) — offline it simply leaves the
           snapshot figures painted in place. */
        let balance = null
        let bchFailed = false

        try {
            balance = await this.getBalance('BCH', 'USD')
        } catch (err) {
            console.error('Balance fetch failed:', err) // eslint-disable-line no-console
            bchFailed = true
        }

        if (balance) {
            this.walletBalance = balance
        }

        /* First-run backup reminder: only for an EXISTING wallet (master
           seed set) that has never viewed its SeedVault phrase once
           (profile flag `f.bb`). Re-prompts each launch until viewed. */
        this.backupReminder = !!this.masterSeed && !((this.getFlags || {}).bb)

        /* The TRANSPARENT PUSD balance (the Naked Cash tile) — fetched
           INDEPENDENTLY (a failure never zeroes the other tiles), and only
           when the active network tracks a PUSD category. On failure the
           snapshot figure painted above STAYS (the per-field offline
           fallback; null when none exists). NOTE: getTokenBalance returns
           RAW base units as BigInt — the SNAPSHOT stores its decimal
           STRING (formatPusd accepts a decimal-string; the persist
           serializer THROWS on BigInt — the pool.multi6Scan lesson). */
        let pusdFailed = false

        const pusdCategory = getTokenCategory(this.getNetwork, 'PUSD')
        if (pusdCategory) {
            /* The per-field snapshot fallback (null when none exists) —
               used on ANY PUSD failure below. */
            const fallbackPusd = (snapshot && snapshot.nakedPusd !== null && snapshot.nakedPusd !== undefined)
                ? snapshot.nakedPusd
                : null

            try {
                const pusd = await this.getTokenBalance('BCH', pusdCategory)

                /* getTokenBalance returns NULL on error (its own catch
                   renders an em-dash rather than a misleading 0) — that
                   counts as a failure here too: the snapshot figure
                   painted above STAYS beneath the offline banner (real
                   last-known data, never a fabricated 0). */
                if (pusd === null || pusd === undefined) {
                    pusdFailed = true
                    this.nakedPusd = fallbackPusd
                } else {
                    this.nakedPusd = pusd
                }
            } catch (err) {
                console.error('PUSD balance fetch failed:', err) // eslint-disable-line no-console
                pusdFailed = true
                this.nakedPusd = fallbackPusd
            }
        }

        /* STALE DISPLAY FLAG: TRUE when a live fetch FAILED (the display
           then shows the persisted snapshot — or the zero-init pre-first-
           fetch) — the OfflineBanner (App shell) clearly states the wallet
           is CURRENTLY OFFLINE. A fully-live mount clears the flag
           (created() re-runs on every route mount, so a recovered
           connection un-banners on return to the Dashboard). */
        this.$store.commit('offline/setStale', bchFailed || pusdFailed)

        /* Persist the LAST-KNOWN snapshot — only on a live walletBalance
           fetch (a null return is the pre-setup state; snapshotting the
           zero-init display would overwrite good figures with zeros).
           The PUSD field carries the figure currently displayed (the
           live BigInt as its string, or the snapshot string restored
           above), so a partial-offline mount never loses the last
           good figure. */
        if (balance) {
            this.$store.commit('offline/setBalances', {
                net: this.getNetwork,
                walletBalance: balance,
                nakedPusd: (this.nakedPusd !== null && this.nakedPusd !== undefined)
                    ? String(this.nakedPusd)
                    : null,
                at: Date.now(),
            })
        }
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the hero card (solid primary, 28dp corners,
 * elevation-2, the onPrimary display figure), the glass stat chips, the
 * tonal WizardConnect card (secondaryContainer) and the filled action
 * cards (surfaceContainerHigh) are all template utilities; the entrance
 * is the shared --animate-rise motion token. No scoped CSS remains.
 */
</style>
