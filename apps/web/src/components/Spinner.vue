<template>
    <!-- M3 CIRCULAR PROGRESS (indeterminate) — m3.material.io/components/progress:
         the rotating arc replaces the legacy 8-dot "Load Awesome" choreography.
         No props, no logic (the call sites are unchanged). -->
    <figure class="block w-[64px] h-[64px] m-0 mx-auto mb-[24px]">
        <div class="w-full h-full rounded-full border-4 border-solid border-spinner border-t-primary animate-spin" />
    </figure>
</template>

<script>
export default {
    props: {
        //
    },
    data: () => {
        return {
            //
        }
    },
    mounted: async function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): the spinner is a single Tailwind-built rotating
 * arc (border ring + `animate-spin`); no scoped CSS remains.
 */
</style>
