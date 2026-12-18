<template>
    <main class="flex-1 flex flex-col items-center justify-between h-full short:pt-[40px] px-0 overflow-y-auto">
        <div class="w-full max-w-[560px] md:max-w-[720px] flex-1 flex flex-col items-center justify-center px-[12px] py-[28px] md:px-[24px]">
            <!-- Hero mark: THE BRAND MASK (makeover 2026-12-15) — the same
                 ORIGINAL masquerade artwork as the Splash hero, in its
                 theme-aware form (primary linework + the theme-FIXED carnival
                 brand trio for the ribbons/confetti, which read on light AND
                 dark). Replaces the inherited fork's `rocketman` Lottie
                 (ruling 1) — no JS, no Lottie, no asset fetch. -->
            <div class="relative w-[210px] h-[150px] shrink-0 mb-[4px]">
                <div class="absolute -inset-x-5 inset-y-3 rounded-full bg-primary/25 blur-2xl" aria-hidden="true"></div>
                <svg class="relative h-full w-full" viewBox="0 0 260 210" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="The Nito masquerade mark">
                    <!-- The mask: primary line-art, surface-filled eyes. -->
                    <path d="M130 54 C110 42 74 44 54 62 C38 78 32 104 38 128 C44 150 72 164 100 156 C114 152 124 144 130 138 C136 144 146 152 160 156 C188 164 216 150 222 128 C228 104 222 78 206 62 C186 44 150 42 130 54 Z"
                        class="fill-primary/10 stroke-primary" stroke-width="2.5" stroke-linejoin="round" />
                    <path d="M68 98 C76 86 98 84 110 96 C112 110 100 122 82 120 C70 116 64 108 68 98 Z"
                        class="fill-bg stroke-primary/70" stroke-width="1.5" stroke-linejoin="round" />
                    <path d="M192 98 C184 86 162 84 150 96 C148 110 160 122 178 120 C190 116 196 108 192 98 Z"
                        class="fill-bg stroke-primary/70" stroke-width="1.5" stroke-linejoin="round" />

                    <!-- The ribbons + confetti: the carnival brand trio. -->
                    <path d="M40 118 C24 140 18 166 24 194" class="stroke-brand-teal" stroke-width="3" stroke-linecap="round" />
                    <path d="M52 134 C40 156 36 176 38 198" class="stroke-brand-gold" stroke-width="3" stroke-linecap="round" />
                    <path d="M220 118 C236 140 242 166 236 194" class="stroke-brand-coral" stroke-width="3" stroke-linecap="round" />
                    <path d="M208 134 C220 156 224 176 222 198" class="stroke-brand-teal" stroke-width="3" stroke-linecap="round" />
                    <path d="M46 45 Q46 52 53 52 Q46 52 46 59 Q46 52 39 52 Q46 52 46 45 Z" class="fill-brand-gold" />
                    <path d="M216 40 Q216 46 222 46 Q216 46 216 52 Q216 46 210 46 Q216 46 216 40 Z" class="fill-brand-coral" />
                    <path d="M196 72 Q196 76 200 76 Q196 76 196 80 Q196 76 192 76 Q196 76 196 72 Z" class="fill-brand-teal" />
                    <path d="M66 74 Q66 78 70 78 Q66 78 66 82 Q66 78 62 78 Q66 78 66 74 Z" class="fill-primary/80" />
                    <circle cx="30" cy="92" r="2.5" class="fill-brand-teal/80" />
                    <circle cx="234" cy="88" r="2.5" class="fill-brand-gold/80" />
                    <circle cx="88" cy="40" r="2" class="fill-brand-coral/80" />
                    <circle cx="172" cy="38" r="2" class="fill-primary/80" />
                </svg>
            </div>

            <!-- Onboarding card (dark surface: readable in light AND dark theme) -->
            <div class="w-full mt-[20px] rounded-[28px] bg-primary-container border-0 shadow-[0_3px_14px_rgba(0,0,0,0.18)] p-[22px] md:p-[36px] animate-rise">
                <div class="flex items-center gap-[12px]">
                    <span class="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full bg-secondary text-secondary-fg text-[20px] font-medium shrink-0">!</span>
                    <h2 class="text-[22px] md:text-[28px] font-medium text-on-primary-container">Before you start</h2>
                </div>

                <p class="text-[16px] leading-[24px] mt-[14px] text-on-primary-container/90">
                    Nito Cash is a low-security wallet built for the <strong class="font-medium">CONVENIENCE</strong>
                    and <strong class="font-semibold">EDUCATION</strong> of newcomers to the Wonderful World of Crypto.
                </p>

                <p class="text-[16px] leading-[24px] mt-[10px] text-on-primary-container/90">
                    We highly recommend that you <strong class="font-medium">ONLY</strong> send &amp; receive
                    small amounts of crypto(currency).
                </p>

                <!-- The three onboarding promises, carrying the shared
                     inline-SVG icon family (makeover T1 — the emoji era ends):
                     shield-lock for KEYS, the brand masquerade mark for
                     PRIVACY, the bolt for ZK speed. -->
                <ul class="mt-[16px] grid grid-cols-1 sm:grid-cols-3 gap-[10px]">
                    <li class="flex items-start gap-[8px] rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        <svg class="shrink-0 mt-[1px]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 3l7 2.8v5.4c0 4.3-2.9 7.3-7 8.8-4.1-1.5-7-4.5-7-8.8V5.8L12 3Z" />
                            <circle cx="12" cy="10" r="1.6" />
                            <path d="M12 11.6v2.6" />
                        </svg>
                        <span>Your keys stay on this device — encrypted, never uploaded</span>
                    </li>
                    <li class="flex items-start gap-[8px] rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        <svg class="shrink-0 mt-[1px]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 4C7 4 3.5 6.5 3.5 9.5c0 3 1.5 6 3.5 6.7 2 .7 3-2.2 5-2.2s3 2.9 5 2.2c2-.7 3.5-3.7 3.5-6.7C20.5 6.5 17 4 12 4Z" />
                            <circle cx="8.8" cy="9.6" r="1.1" fill="currentColor" stroke="none" />
                            <circle cx="15.2" cy="9.6" r="1.1" fill="currentColor" stroke="none" />
                        </svg>
                        <span>Shield stablecoins in the private pool — sender, receiver &amp; amount hidden</span>
                    </li>
                    <li class="flex items-start gap-[8px] rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        <svg class="shrink-0 mt-[1px]" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M13 2 4.5 13.5H10l-1 8.5 8.5-11.5H12l1-8.5Z" />
                        </svg>
                        <span>Payments verify with zero-knowledge proofs, right in your browser</span>
                    </li>
                </ul>

                <!-- Seed-phrase strength (owner ruling 2026-12-15, REVISED
                     same-day): 24 words DEFAULT — the whole stack stays
                     level at 128-bit under Grover; 12 words stays available.
                     BOTH restorable: Restore accepts 12/15/18/21/24-word
                     phrases from any BIP39 wallet. -->
                <div class="mt-[20px]">
                    <div class="text-[13px] leading-[18px] font-medium text-on-primary-container">Seed phrase strength</div>
                    <div class="mt-[8px] grid grid-cols-2 gap-[8px]">
                        <button type="button"
                            class="rounded-[12px] px-[10px] py-[10px] text-[13px] leading-[18px] font-semibold border"
                            :class="seedWords === 12
                                ? 'bg-primary text-primary-fg border-transparent'
                                : 'bg-primary/12 text-on-primary-container border-primary/25'"
                            @click="seedWords = 12">
                            12 words
                            <div class="text-[11px] leading-[15px] font-medium mt-[2px]" :class="seedWords === 12 ? 'text-primary-fg/85' : 'text-on-primary-container/70'">
                                Lighter — 128-bit
                            </div>
                        </button>
                        <button type="button"
                            class="rounded-[12px] px-[10px] py-[10px] text-[13px] leading-[18px] font-semibold border"
                            :class="seedWords === 24
                                ? 'bg-primary text-primary-fg border-transparent'
                                : 'bg-primary/12 text-on-primary-container border-primary/25'"
                            @click="seedWords = 24">
                            24 words
                            <div class="text-[11px] leading-[15px] font-medium mt-[2px]" :class="seedWords === 24 ? 'text-primary-fg/85' : 'text-on-primary-container/70'">
                                Default — 256-bit
                            </div>
                        </button>
                    </div>
                    <p class="text-[11px] leading-[15px] mt-[6px] text-on-primary-container/75">
                        24 words keeps the whole wallet — including the Quantum Vault — at
                        128-bit security, even against a quantum attacker. Restoring accepts
                        12, 15, 18, 21 or 24-word phrases from any BIP39 wallet.
                    </p>
                </div>

                <div class="mt-[16px] flex flex-col gap-[12px]">
                    <Button @click.native="create" label="Create a NEW wallet" />

                    <Button @click.native="$router.push('restore')" label="Connect an existing wallet with its Seed Phrase" blank />

                    <Button @click.native="$router.push('connect')" label="Connect an external wallet (WizardConnect)" blank />
                </div>
            </div>
        </div>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions, mapGetters, mapState } from 'vuex'

/* Import components. */
import { Button } from '@/components'

/* Import the CSPRNG (the 12/24-word seed regeneration). */
import { randomHex } from '@/lib/bch/crypto'

/* Import icons. */
import '@/compiled-icons/alarm'
import Animation from '@/components/Animation.vue'

export default {
    components: {
        Button,
        Animation,
    },
    data: () => {
        return {
            bitbox: null,

            /* Seed-phrase strength (24 DEFAULT — the owner's revised
               ruling 2026-12-15; 12 available — the create() regeneration
               below enforces the choice). */
            seedWords: 24,
        }
    },
    computed: {
        ...mapState({
            masterIV: state => state.profile.miv,
            masterSeed: state => state.profile.ms,
        }),

        ...mapGetters('wallets', [
            'getAccountsByWallet',
        ]),
    },
    methods: {
        ...mapActions('profile', [
            'updateMasterSeed',
        ]),

        ...mapActions('wallets', [
            'addImportedSeed',
            'createWallet',
        ]),

        async create() {
            /* Match the master seed to the chosen strength BEFORE the
               accounts are created (the FRESH-INSTALL path only — Setup
               redirects existing wallets to the dashboard in created();
               the boot-time seed is CSPRNG-fresh either way, so a
               regenerate-to-24 simply replaces an unused seed). */
            const wantBytes = this.seedWords === 24 ? 32 : 16

            if (!this.masterSeed || this.masterSeed.length !== wantBytes * 2) {
                this.updateMasterSeed(randomHex(wantBytes))
            }

            /* Create new wallet. */
            this.createWallet()

            /* Continue to the DASHBOARD (the app's home screen: total
               balance + Send/Receive/History/Concierge). The per-wallet
               screens are MODALS over it — landing on one directly leaves
               the user with no dashboard underneath (reported bug: the
               homepage redirected to `#/wallets/nito-cash`). */
            setTimeout(() => {
                this.$router.replace('/dashboard')
            }, 1000)
        },

        /**
         * Initialize Scan Data
         *
         * For Android devices, we will use ZXing to scan QR Codes.
         * This is the return data from the app.
         */
        initScanData() {
            /* Parse the query string for shortcut. */
            if (window.location && window.location.search) {
                /* Set param (remove &). */
                const param = window.location.search.substr(1)

                if (param.slice(0, 4) === 'scan') {
                    const address = decodeURIComponent(param.slice(5))
                    console.log('SCAN ADDRESS', address)

                    // FIXME: Validate bitcoin cash address

                    /* Redirect to payment (the Send screen prefills the
                       receiver from the same `?scan=` query). */
                    this.$router.replace('send')

                    return true
                }
            }

            return false
        },

        /**
         * Initialize Sponsored Wallet
         *
         * These wallets are received by attaching a UUID to the wallet URL.
         *
         * eg. https://nito.cash?47a49dfe-2fe4-4343-b81e-947580f243f0
         *     will generate a new seed `47a49dfe-2fe4-4343-b81e-947580f243f0`
         */
        initSponsorWallet() {
            /* Parse the query string for shortcut. */
            if (window.location && window.location.search) {
                /* Set param (remove &). */
                const param = window.location.search.substr(1)

                /* Handle uuid wallet seeds. */
                if (param.length === 36) {
                    /* Add sponsor wallet (private key) seed. */
                    this.addImportedSeed(param)

                    /* Sponsorship DOES exist. */
                    // NOTE: We must notify the user.
                    return true
                }
            }

            /* Sponsorship DOES NOT exists. */
            return false
        },

    },
    created: function () {
        /* Initialize scan data. */
        if (this.initScanData()) {
            return
        }

        /* Initialize sponsored wallet. */
        this.initSponsorWallet()

        /* Validate wallet accounts. */
        if (this.getAccountsByWallet('BCH')) {
            /* Existing wallet: go to the DASHBOARD (home), NOT to a wallet
               modal. (Reported bug: loading nito.cash/#/ redirected to
               nito.cash/#/wallets/nito-cash instead of #/dashboard.) */
            return this.$router.replace('/dashboard')
        }
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the onboarding card is a primaryContainer
 * tonal card (onPrimaryContainer text — readable in BOTH themes, replacing
 * the fixed dark gradient); the entrance is the shared --animate-rise
 * token; the hero svg sizing is a child variant. No scoped CSS remains.
 */
</style>
