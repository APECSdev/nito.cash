<template>
    <Popup :active="active">
        <section class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-48px)] max-w-[calc(var(--max-width)-48px)] max-h-[calc(100%-48px)] overflow-y-auto bg-list-bg rounded-[28px] shadow-[0_12px_40px_rgba(0,0,0,0.25)] [-webkit-overflow-scrolling:touch]">
            <header class="pt-[24px] px-[24px] text-center text-[24px] leading-[32px] font-normal text-fg">SeedVault — wallet backup</header>

            <article class="px-[24px] pt-[24px] pb-[16px]">
                <p class="seed-warning text-[14px] leading-[20px] mb-[16px] text-fg">
                    <strong>Write these words down and keep them safe.</strong>
                    This is the ONLY way to recover this wallet. Anyone with
                    these words can spend your funds — never share them.
                </p>

                <div class="seed-words grid grid-cols-3 gap-[6px] pt-[14px] px-[12px] pb-[14px] bg-box-bg border border-solid border-input-border rounded-[16px] text-[13px] leading-[18px] text-center break-words select-all">
                    <span v-for="(word, index) of words" :key="index">{{word}}</span>
                </div>

                <footer class="flex flex-col gap-[8px] pt-[16px] pb-[8px]">
                    <Button @click.native="copy" :label="copied ? 'Copied ✓' : 'Copy SeedVault'" />

                    <Button
                        @click.native="$emit('close-seed-vault')"
                        label="Done"
                        blank />
                </footer>
            </article>
        </section>
    </Popup>
</template>

<script>
/* Initialize vuex. */
import { mapGetters } from 'vuex'

/* Import popup manager. */
import Popup from './Popup'

/* Import components. */
import { Button } from '@/components'

/* Import crypto helpers (master entropy -> BIP39 mnemonic). */
import { mnemonicFromEntropy } from '@/lib/bch/crypto.js'

export default {
    components: {
        Button,
        Popup,
    },
    props: {
        active: Boolean,
    },
    data: () => {
        return {
            copied: false,
            copiedTimer: null,
        }
    },
    computed: {
        ...mapGetters('profile', [
            'getMasterSeed',
        ]),

        /* The wallet's BIP39 recovery phrase (from the master entropy). */
        mnemonic() {
            /* Validate (master) seed. */
            if (!this.getMasterSeed) {
                return ''
            }

            /* Return (BIP39) mnemonic. */
            return mnemonicFromEntropy(this.getMasterSeed)
        },

        /* The mnemonic, split into words (for the display grid). */
        words() {
            return this.mnemonic ? this.mnemonic.split(' ') : []
        },
    },
    methods: {
        /**
         * Copy (SeedVault) mnemonic
         */
        copy() {
            /* Validate (mnemonic). */
            if (!this.mnemonic) {
                return
            }

            /* Set clipboard. */
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(this.mnemonic).catch(() => {})
            }

            /* Update (copied) display state. */
            this.copied = true

            clearTimeout(this.copiedTimer)

            this.copiedTimer = setTimeout(() => {
                this.copied = false
            }, 1600)
        },
    },
    beforeUnmount() {
        /* Cleanup (copied) timer. */
        clearTimeout(this.copiedTimer)
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the dialog card (28dp corners + scroll
 * containment), the headline header, the word grid (an M3 outlined card:
 * surface, outline border, 16dp corners) and the footer spacing are template
 * utilities; the `seed-warning`/`seed-words` classes are kept as hooks; no
 * scoped CSS remains.
 */
</style>
