<template>
    <!-- Same onboarding-card aesthetic as Setup (fixed dark surface, readable
         in BOTH themes). -->
    <main class="flex-1 flex flex-col items-center justify-center h-full px-0 overflow-y-auto">
        <div class="w-full max-w-[560px] md:max-w-[720px] flex-1 flex flex-col items-center justify-center px-[12px] py-[28px] md:px-[24px]">
            <div class="w-full rounded-[28px] bg-primary-container border-0 shadow-[0_3px_14px_rgba(0,0,0,0.18)] p-[22px] md:p-[36px] animate-rise">
                <div class="flex items-center gap-[12px]">
                    <!-- The shared inline-SVG family (makeover T1): the key
                         glyph replaces the emoji. -->
                    <span class="inline-flex h-[38px] w-[38px] items-center justify-center rounded-full bg-secondary text-secondary-fg shrink-0">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="7.5" cy="15.5" r="3.8" />
                            <path d="M10.3 12.7 19 4l1.5 1.5-1.8 1.8 1.5 1.5-2 2-1.5-1.5-2.4 2.4" />
                        </svg>
                    </span>
                    <h2 class="text-[22px] md:text-[28px] font-medium text-on-primary-container">Connect with Seed Phrase</h2>
                </div>

                <p class="text-[16px] leading-[24px] mt-[14px] text-on-primary-container/90">
                    Enter the BIP39 recovery phrase of the wallet you want to connect.
                    Phrases from the nito SeedVault and from other BIP39-compatible
                    wallets are both supported.
                </p>

                <p class="flex items-start gap-[6px] text-[13px] leading-[18px] mt-[10px] text-warning-text">
                    <svg class="shrink-0 mt-[1px]" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 4 21.5 20H2.5L12 4Z" stroke-linejoin="round" />
                        <path d="M12 10v4.5" />
                        <circle cx="12" cy="17.2" r="0.4" fill="currentColor" stroke="none" />
                    </svg>
                    <span>Connecting replaces the wallet currently in this app — its balances,
                    history and pool notes are cleared. Back it up first
                    (Settings → Wallet → Create SeedVault).</span>
                </p>

                <textarea
                    v-model="phrase"
                    class="input-base mt-[16px] w-full"
                    rows="4"
                    placeholder="abandon abandon abandon … about"
                    spellcheck="false"
                    autocomplete="off"
                    autocapitalize="none"
                ></textarea>

                <p class="text-[13px] leading-[18px] mt-[8px]" :class="wordCount ? 'text-on-primary-container/75' : 'text-on-primary-container/50'">
                    {{ wordCount }} word{{ wordCount === 1 ? '' : 's' }} — 12, 15, 18, 21 or 24 words
                </p>

                <p v-if="error" class="text-[13px] leading-[18px] mt-[8px] text-warning-text font-medium">{{ error }}</p>

                <div class="mt-[20px] flex flex-col gap-[12px]">
                    <Button @click.native="connect" label="Connect Wallet" />

                    <Button @click.native="$router.replace('setup')" label="Back" blank />
                </div>
            </div>
        </div>
    </main>
</template>

<script>
/* Initialize vuex. */
import { mapActions } from 'vuex'

/* Import components. */
import { Button } from '@/components'

export default {
    components: {
        Button,
    },
    data: () => {
        return {
            /* The (typed/pasted) seed phrase. */
            phrase: '',

            /* Inline (validation) error. */
            error: null,
        }
    },
    computed: {
        /* Live word count (helps the user see the phrase shape). */
        wordCount() {
            return String(this.phrase || '').trim().split(/\s+/).filter(Boolean).length
        },
    },
    methods: {
        ...mapActions([
            'displayNotification',
        ]),

        ...mapActions('wallets', [
            'restoreWallet',
        ]),

        /**
         * Connect (restore) the wallet from the seed phrase.
         */
        async connect() {
            /* Reset (validation) error. */
            this.error = null

            try {
                /* Validate + restore (throws on an invalid phrase, BEFORE
                   anything is overwritten). */
                await this.restoreWallet(this.phrase)
            } catch (err) {
                /* Display inline error. */
                this.error = err.message ? err.message.split(';')[0] : String(err)

                return
            }

            /* Do not leave the phrase lingering in the input. */
            this.phrase = ''

            /* Display notification. */
            this.displayNotification('Wallet connected')

            /* Continue to the DASHBOARD (home: total balance + actions).
               The wallet screens are modals over it, so landing on one
               directly leaves no dashboard underneath. */
            this.$router.replace('/dashboard')
        },
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): mirrors Setup.vue — the connect card is a
 * primaryContainer tonal card; the warning texts use the error-text token;
 * the entrance is the shared --animate-rise token. No scoped CSS remains.
 */
</style>
