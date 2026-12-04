<template>
    <main class="flex-1 flex flex-col items-center justify-between h-full short:pt-[40px] px-0 overflow-y-auto">
        <BlazeBanner />

        <div class="w-full max-w-[560px] md:max-w-[720px] flex-1 flex flex-col items-center justify-center px-[12px] py-[28px] md:px-[24px]">
            <!-- Hero mark (animated Rocketman Lottie — same artwork as Splash) -->
            <div class="relative h-[180px] w-[180px] [&_svg]:h-auto">
                <div class="absolute inset-0 rounded-full bg-primary/25 blur-2xl" aria-hidden="true"></div>
                <Animation type="rocketman" />
            </div>

            <!-- Onboarding card (dark surface: readable in light AND dark theme) -->
            <div class="w-full mt-[20px] rounded-[28px] bg-primary-container border-0 shadow-[0_3px_14px_rgba(0,0,0,0.18)] p-[22px] md:p-[36px] animate-rise">
                <div class="flex items-center gap-[12px]">
                    <span class="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full bg-secondary text-secondary-fg text-[20px] font-medium shrink-0">!</span>
                    <h2 class="text-[22px] md:text-[28px] font-medium text-on-primary-container">Before you start</h2>
                </div>

                <p class="text-[16px] leading-[24px] mt-[14px] text-on-primary-container/90">
                    Nito.cash is a low-security wallet built for the <strong class="font-medium">CONVENIENCE</strong>
                    and <strong class="font-semibold">EDUCATION</strong> of newcomers to the Wonderful World of Crypto.
                </p>

                <p class="text-[16px] leading-[24px] mt-[10px] text-on-primary-container/90">
                    We highly recommend that you <strong class="font-medium">ONLY</strong> send &amp; receive
                    small amounts of crypto(currency).
                </p>

                <ul class="mt-[16px] grid grid-cols-1 sm:grid-cols-3 gap-[10px]">
                    <li class="rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        🔐 Your keys stay on this device — encrypted, never uploaded
                    </li>
                    <li class="rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        🕶️ Shield stablecoins in the private pool — sender, receiver &amp; amount hidden
                    </li>
                    <li class="rounded-[16px] bg-primary/12 px-[13px] py-[12px] text-[13px] leading-[18px] text-on-primary-container/90">
                        ⚡ Payments verify with zero-knowledge proofs, right in your browser
                    </li>
                </ul>

                <div class="mt-[20px] flex flex-col gap-[12px]">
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
import { BlazeBanner, Button } from '@/components'

/* Import icons. */
import '@/compiled-icons/alarm'
import Animation from '@/components/Animation.vue'

export default {
    components: {
        BlazeBanner,
        Button,
        Animation,
    },
    data: () => {
        return {
            bitbox: null,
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
            //
        ]),

        ...mapActions('wallets', [
            'addImportedSeed',
            'createWallet',
        ]),

        async create() {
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
