<template>
    <Popup active>
        <section class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-48px)] max-w-[calc(var(--max-width)-48px)] bg-list-bg rounded-[28px] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
            <header class="pt-[24px] px-[24px] text-center text-[24px] leading-[32px] font-normal text-fg">Backup Your Wallet</header>

            <article class="px-[24px] pt-[20px]">
                <div class="block h-[140px] mb-[30px]">
                    <Animation type="president" />
                </div>

                <p class="text-center mb-[20px] text-[14px] leading-[20px] tracking-[0.25px] text-fg">
                    If you use your browser in Incognito mode, or your browser cache is reset, you can lose your funds.
                </p>

                <p class="text-center mb-[20px] text-[14px] leading-[20px] tracking-[0.25px] text-fg">
                    <strong>Would you like to backup your wallet now?</strong>
                </p>
            </article>

            <footer class="flex gap-[8px] p-0 px-[24px] pb-[24px]">
                <Button @click.native="deny" label="Not now" double />
                <Button @click.native="confirm" label="Show my backup" double />
            </footer>
        </section>
    </Popup>
</template>

<script>
/* Import popup manager. */
import Popup from './Popup'

/* Import components. */
import { Animation, Button } from '@/components'

export default {
    components: {
        Animation,
        Button,
        Popup,
    },
    props: {
        showExport: Boolean,
    },
    data: () => {
        return {
            // active: null,
        }
    },
    emits: ['confirm-backup', 'deny-backup'],
    methods: {
        /**
         * Confirm (Wallet Backup)
         *
         * The parent (Dashboard) opens the SeedVault popup (the real seed
         * display + copy) and marks the backup done once it closes.
         */
        confirm() {
            this.$emit('confirm-backup')
        },

        /**
         * Deny (Wallet Backup)
         *
         * "Not now" — the prompt dismisses for THIS session; the parent
         * re-prompts on the next launch until the seed has been viewed once.
         */
        deny() {
            this.$emit('deny-backup')
        }
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the dialog card (28dp corners, surface,
 * elevation shadow), the headline header (no colored band — M3 dialogs keep
 * plain surface) and the article/footer spacing are utilities on the
 * template; no scoped CSS remains.
 */
</style>
