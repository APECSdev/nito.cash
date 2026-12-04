<template>
    <Popup active>
        <section class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-48px)] max-w-[calc(var(--max-width)-48px)] bg-list-bg rounded-[28px] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.25)]">
            <header class="pt-[24px] px-[24px] text-center text-[24px] leading-[32px] font-normal text-fg">Hey! You have money waiting</header>

            <article class="px-[24px] pt-[20px]">
                <div class="block h-[140px] mb-[30px]">
                    <Animation type="pay" />
                </div>

                <p class="text-center mb-[20px] text-[14px] leading-[20px] tracking-[0.25px] text-fg">
                    You currently have <strong>$0.00</strong> in crypto waiting to be imported into your wallet.
                </p>

                <p class="text-center mb-[20px] text-[14px] leading-[20px] tracking-[0.25px] text-fg">
                    <strong>Would you like to import that money now?</strong>
                </p>
            </article>

            <footer class="flex gap-[8px] p-0 px-[24px] pb-[24px]">
                <Button @click.native="close" label="No" double />
                <Button @click.native="confirm" label="Yes" double />
            </footer>
        </section>
    </Popup>
</template>

<script>
/* Initialize vuex. */
import { mapActions } from 'vuex'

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
        // showImport: Boolean,
    },
    data: () => {
        return {
            // active: null,
        }
    },
    methods: {
        ...mapActions([
            'displayError',
            'displayNotification',
        ]),

        /**
         * Confirm (Wallet Import)
         */
        confirm() {
            console.log('TODO: Process import of seed wallet.')

            // TODO: Process import of seed wallet.
            this.displayNotification('Wallet funds imported successfully!')

            /* Emit to parent. */
            this.$emit('close-import')
        },

        /**
         * Close (Wallet Import)
         */
        close() {
            console.log('CLOSING..')

            /* Emit to parent. */
            this.$emit('close-import')
        },
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): same dialog conversion as Backup.vue —
 * card + headline header + spacing are template utilities; no scoped CSS.
 */
</style>
