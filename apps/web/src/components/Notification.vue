<template>
    <main>
        <!-- transition:fly={{ x: 20, duration: 200, opacity: 0, easing: quintOut }} -->
        <p v-if="notification"  @:click="notification = null"
            class="cursor-pointer absolute top-[65px] left-0 w-full h-[55px] leading-[55px] text-center font-medium text-[14px] tracking-[0.1px] text-success-fg bg-success z-10">
            {{notification}}
        </p>

        <!-- transition:fly={{ x: 20, duration: 200, opacity: 0, easing: quintOut }} -->
        <p
            v-if="error"
            class="error cursor-pointer absolute top-[65px] left-0 w-full h-[55px] leading-[55px] text-center font-medium text-[14px] tracking-[0.1px] text-warning-fg bg-warning z-10"

            @click="error = null">
            {{error}}
        </p>
    </main>
</template>

<script>
export default {
    computed: {
        error: {
            get: function () {
                /* Return error message. */
                return this.$store.state.system.em
            },
            set: function (_message) {
                /* Commit error message. */
                this.$store.commit('system/setError', _message)
            }
        },
        notification: {
            get: function () {
                /* Return notification message. */
                return this.$store.state.system.nm
            },
            set: function (_message) {
                /* Commit notification message. */
                this.$store.commit('system/setNotification', _message)
            }
        },
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the banners keep their full-width top-slot
 * layout (their prominence is functional) and gain the M3 label-large type +
 * the role-paired colors: success -> bg-success/text-success-fg (the M3
 * green role), error -> bg-warning/text-warning-fg (the M3 error role —
 * both theme-aware via the tokens). The `error` marker class is kept.
 */
</style>
