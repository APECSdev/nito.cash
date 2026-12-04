<template>
    <!-- M3 DIALOG SCRIM: 32% black + blur (m3.material.io/components/dialogs).
         Fully-conditional utilities — no two same-property utilities compete
         (bg/opacity/pointer-events branches live in :class). -->
    <div
        class="popup fixed top-1/2 left-1/2 w-full h-full max-w-[var(--max-width)] max-h-[var(--max-height)] -translate-x-1/2 -translate-y-1/2 overflow-hidden flex items-center justify-center z-[3] transition-opacity duration-200 ease-[cubic-bezier(0.2,0,0,1)] xs-mobile:max-w-full xs-mobile:max-h-full"
        :class="[{ active: activeFlag, solid },
            solid ? 'bg-bg' : 'bg-popup-bg backdrop-blur-[10px] backdrop-saturate-125',
            activeFlag ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none']">
        <slot />
    </div>
</template>

<script>
export default {
    props: {
        active: [Boolean, String],
        solid: Boolean,
    },
    computed: {
        /* NOTE (Vue 3): the template's `:class="{ active }"` reads this computed
           (shadowing the prop), and the escape handler writes it. A computed
           set() avoids the "mutating a prop" anti-pattern / Vue 3 read-only
           proxy TypeError. The parent owns `active` (1-way data flow) and never
           listened for a close event, so the write is a no-op: pressing escape
           leaves visibility unchanged, exactly as the original Vue 2 code did
           logically (its local prop write was never synced to the parent). */
        activeFlag: {
            get() {
                return this.active
            },
            set(_value) {
                /* No-op (see NOTE above). */
            },
        },
    },
    created: function () {
        /* Setup escape key press.
           NOTE: Added as a LISTENER (removed on unmount) — the previous
           `document.onkeydown =` ASSIGNMENT clobbered (and was clobbered
           by) every other popup's global escape handler. */
        document.addEventListener('keydown', this.onKeydown)
    },
    beforeUnmount() {
        /* Remove (escape) key handler. */
        document.removeEventListener('keydown', this.onKeydown)
    },
    methods: {
        /**
         * On (document) Keydown
         */
        onKeydown(evt) {
            /* Capture window event. */
            evt = evt || window.event

            /* Detect `escape` key. */
            if (evt.keyCode === 27) {
                /* Set flag. */
                this.activeFlag = null
            }
        },
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the scoped CSS is GONE — the scrim, blur,
 * sizing and the active/solid state branches are utilities on the template
 * above. The `active` / `solid` marker classes are kept as state hooks.
 */
</style>
