<template>
    <!-- M3 SEGMENTED RAIL (m3.material.io/components/segmented-buttons): the
         container is the surface-container-high pill; the SELECTED segment is
         the filled secondaryContainer pill with onSecondaryContainer text;
         inactive segments get the 8% on-surface hover state layer. -->
    <nav class="flex shrink-0 m-[14px] mb-[6px] p-[4px] gap-[4px] rounded-full bg-tab-bg">
        <button
            v-for="item of tabs"
            :key="item"
            v-bind:value="tab"
            @click="updateTab(item)"
            class="relative flex-1 rounded-full font-medium tracking-[0.1px] h-[44px] leading-[44px] text-[14px] transition-colors duration-200 ease-[cubic-bezier(0.2,0,0,1)]"
            :class="item === activeTab
                ? 'active bg-secondary text-secondary-fg'
                : 'text-fg-muted hover:text-fg hover:bg-fg/8'">
            {{item}}
        </button>
    </nav>
</template>

<script>
export default {
    props: {
        tab: String,
        tabs: Array,
    },
    data: () => {
        return {
            selectedTab: null,
        }
    },
    computed: {
        // NOTE: We use `activeTab` to avoid mutating the parent's (tab) prop.
        activeTab: function () {
            return this.selectedTab ? this.selectedTab : this.tab
        },
    },
    methods: {
        updateTab(_item) {
            /* Update selected tab. */
            this.selectedTab = _item

            /* Emit tab update (to parent). */
            this.$emit('tab-change', _item)
        }
    }

}
</script>

<style scoped>
/*
 * REDESIGN: the underline-style tab strip is now a segmented pill rail
 * (container = --tab-bg inset panel; active segment = primary pill with a
 * soft halo; inactive = muted text). All styling lives in the template
 * utilities above. The `active` marker class is kept as a state hook (unit
 * tests assert `button.active`) and carries no scoped CSS.
 */
</style>
