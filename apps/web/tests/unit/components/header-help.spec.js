/* Unit tests for the HEADER → HELP wiring (the top-right info button on
   help-enabled Modal views — Receive + Wallet). Kept in its OWN file: a
   shallowMount(Help, { Popup: false }) in the same FILE (the popup-content
   spec pattern) poisons VTU's stub machinery for a later real-Popup mount
   in that file — empirically isolated (see Help.spec.js's history).
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'

import { useStore, StoreCompatPlugin, ensureStoreFacade, getStoreFacade } from '@/store'
import Header from '@/components/Header.vue'

/* The Button stub renders its label PROP (the real Button renders `label`,
   not slot content). */
const buttonStub = { props: ['label'], template: '<button @click="$emit(\'click.native\')">{{ label }}</button>' }

describe('Header info button → Help wiring', () => {
    beforeEach(() => {
        window.localStorage.clear()
        delete globalThis.__nito_store_facade__

        const pinia = createPinia()
        pinia.use(StoreCompatPlugin)
        setActivePinia(pinia)
        ensureStoreFacade(useStore())
    })

    const mountHeader = (help = true) => mount(Header, {
        props: { label: 'Receive', help },
        global: {
            mocks: {
                $store: getStoreFacade(),
                $router: { push: () => {}, back: () => {} },
            },
            stubs: { svgicon: true, Button: buttonStub },
        },
    })

    it('renders the info button only when help is requested', () => {
        expect(mountHeader(true).find('button[aria-label="Help"]').exists()).toBe(true)
        expect(mountHeader(false).find('button[aria-label="Help"]').exists()).toBe(false)
    })

    it('clicking the info button opens the Help popup, Got it closes it', async () => {
        const wrapper = mountHeader()

        /* NOTE: the Popup renders its slot UNCONDITIONALLY (visibility is
           class-only — opacity/pointer-events), so the card exists in the
           DOM from the start; the OPEN/CLOSE state is the `active` class. */
        expect(wrapper.find('.help-card').exists()).toBe(true)
        expect(wrapper.find('.popup').classes()).not.toContain('active')

        await wrapper.find('button[aria-label="Help"]').trigger('click')

        expect(wrapper.vm.showHelp).toBe(true)
        expect(wrapper.find('.popup').classes()).toContain('active')

        const gotIt = wrapper.findAll('button').find((b) => b.text() === 'Got it')
        expect(gotIt).toBeTruthy()
        await gotIt.trigger('click')

        expect(wrapper.vm.showHelp).toBe(false)
        expect(wrapper.find('.popup').classes()).not.toContain('active')
    })

    it('the opened popup shows the help content', async () => {
        const wrapper = mountHeader()

        await wrapper.find('button[aria-label="Help"]').trigger('click')

        const card = wrapper.find('.help-card')
        expect(card.text()).toContain('Receiving')
        expect(card.text()).toContain('Privacy (the shielded pool)')
        expect(card.text()).toContain('Backups')
    })
})
