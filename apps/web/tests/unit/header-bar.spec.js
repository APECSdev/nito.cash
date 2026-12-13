/* The M3 top app bar (src/components/Header.vue) — the END-side action
 * cluster: Help + Close + the SETTINGS GEAR ON EVERY PAGE (the owner's
 * 2026-12-13 ruling; before this the gear lived only on the Dashboard's
 * inline header, where it was also invisible in dark mode — the compiled
 * cog has NO embedded fills and needs text-fg + fill-current). */
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

import Header from '@/components/Header.vue'

const mountBar = ({ path = '/receive', props = {} } = {}) => {
    const push = vi.fn()
    const back = vi.fn()
    const wrapper = mount(Header, {
        props,
        global: {
            stubs: { svgicon: true, Help: true },
            mocks: {
                $route: { path },
                $router: { push, back, replace: vi.fn() },
                $t: (key) => key,
            },
        },
    })
    return { wrapper, push, back }
}

describe('the top app bar settings gear', () => {
    it('shows the gear on a regular page', () => {
        const { wrapper } = mountBar()
        expect(wrapper.find('button[aria-label="Settings"]').exists()).toBe(true)
    })

    it('navigates to /settings (ABSOLUTE path) on click', async () => {
        const { wrapper, push } = mountBar()
        await wrapper.find('button[aria-label="Settings"]').trigger('click')
        expect(push).toHaveBeenCalledWith('/settings')
    })

    it('hides the gear on the Settings page itself (no self-navigation)', () => {
        const { wrapper } = mountBar({ path: '/settings' })
        expect(wrapper.find('button[aria-label="Settings"]').exists()).toBe(false)
    })

    it('keeps the theme-safe visibility classes (the dark-mode live-user bug)', () => {
        const { wrapper } = mountBar()
        const gear = wrapper.find('button[aria-label="Settings"]')
        expect(gear.classes()).toContain('text-fg')
        expect(gear.classes().join(' ')).toContain('[&_svg]:fill-current')
    })

    it('pairs the gear with Help when the page offers help', () => {
        const { wrapper } = mountBar({ props: { help: true } })
        expect(wrapper.find('button[aria-label="Help"]').exists()).toBe(true)
        expect(wrapper.find('button[aria-label="Settings"]').exists()).toBe(true)
    })

    it('keeps Close on secondary flows and hides the gear there (Settings)', async () => {
        const { wrapper, back } = mountBar({ path: '/settings', props: { secondary: true } })
        expect(wrapper.find('button[aria-label="Close"]').exists()).toBe(true)
        expect(wrapper.find('button[aria-label="Settings"]').exists()).toBe(false)
        /* Close still routes back (the pre-existing secondary behavior —
           `goBack()` is `$router.back()`, not push). */
        await wrapper.find('button[aria-label="Close"]').trigger('click')
        expect(back).toHaveBeenCalled()
    })
})
