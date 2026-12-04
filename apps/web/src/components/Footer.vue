<template>
    <!-- M3: the plain variant is the app's action row (Buttons inside); the
         `tooltip` variant is a BOTTOM SHEET (m3.material.io/components/bottom-sheets):
         surface container, 16dp top corners, no hairline. -->
    <footer
        :class="tooltip
            ? 'tooltip block w-full m-0 text-[12px] bg-box-bg rounded-t-[16px] p-5 short:p-4'
            : 'flex w-full gap-[10px] p-5 short:p-4'"
    >
        <slot />
    </footer>
</template>

<script>
export default {
    props: {
        tooltip: Boolean,
    }
}
</script>

<style scoped>
</style>
