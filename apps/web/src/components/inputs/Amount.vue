<template>
    <div class="relative">
        <input
            type="number"
            placeholder="Enter your amount"
            :value="amount"
            @input="updateAmount($event.target.value)"
            class="input-base"
        />

        <span v-if="amount" class="absolute top-[18px] right-[90px] text-[13px] text-light text-right short:top-[15px] short:right-[50px]">{{fiatDisplay}}</span>

        <button
            @click.prevent.stop="dropdown = !dropdown"
            class="absolute top-[8px] right-[8px] w-[75px] h-[36px] rounded-full bg-secondary text-secondary-fg text-center text-[14px] leading-[36px] font-medium tracking-[0.1px] short:top-[4px] short:right-[4px]">
            {{activeUnit}}
        </button>

        <nav
            class="absolute top-[48px] right-0 bg-input-bg shadow-[0px_4px_30px_rgba(0,0,0,0.25)] rounded-[12px] transition-opacity duration-100 ease-[cubic-bezier(0.4,0,0.2,1)]"
            :class="dropdown ? 'active opacity-100 pointer-events-all' : 'opacity-0 pointer-events-none'">
            <button
                v-for="item of units"
                :key="item"
                class="block h-[36px] w-[75px] text-center text-[14px] first:rounded-t-[3px]"
                :class="activeUnit === item ? 'active bg-dropdown-active' : 'bg-input-bg hover:bg-dropdown-hover'"
                @click.prevent="selectUnit(item)">
                {{item}}
            </button>
        </nav>
    </div>
</template>

<script>
/* Initialize vuex. */
import { mapGetters } from 'vuex'

/* Initialize modules. */
import numeral from 'numeral'

export default {
    props: {
        amount: String,
        unit: String,
    },
    data: () => {
        return {
            dropdown: false,
            userAmount: null,
            marketValue: 0,
            currentAmount: 0,
            units: ['satoshis', 'bits', 'mBCH', 'BCH', 'USD'],
            selectedUnit: '',
        }
    },
    computed: {
        ...mapGetters('blockchain', [
            'getTicker',
        ]),

        ...mapGetters('profile', [
            'getFiatCurrency',
        ]),

        // NOTE: We use `selectedUnit` to avoid mutating the parent's (unit) prop.
        activeUnit: function () {
            return this.selectedUnit ? this.selectedUnit : this.unit
        },


        fiatDisplay: function () {
            /* Initialize fiat value. */
            let fiatValue = 0

            // console.log('UNIT (selected)', this.activeUnit)

            /* Calculate satoshi value. */
            const satoshis = this.marketValue / 100000000

            /* Calculate the fiat value. */
            switch(this.activeUnit.toUpperCase()) {
            case 'SATOSHIS':
                fiatValue = (satoshis * this.txAmount) / 100

                if (fiatValue > 1) {
                    fiatValue = numeral(fiatValue).format('$0,0.00')
                } else {
                    fiatValue = numeral(fiatValue).format('$0,0.00[000000]')
                }
                break
            case 'BITS':
                fiatValue = satoshis * this.txAmount

                if (fiatValue > 1) {
                    fiatValue = numeral(fiatValue).format('$0,0.00')
                } else {
                    fiatValue = numeral(fiatValue).format('$0,0.00[0000]')
                }
                break
            case 'MBCH':
                fiatValue = (satoshis * this.txAmount) * 1000

                if (fiatValue > 1) {
                    fiatValue = numeral(fiatValue).format('$0,0.00')
                } else {
                    fiatValue = numeral(fiatValue).format('$0,0.00[00]')
                }
                break
            case 'BCH':
                fiatValue = (satoshis * this.txAmount) * 1000000
                fiatValue = numeral(fiatValue).format('$0,0.00')
                break
            case 'USD':
                fiatValue = numeral(this.txAmount).format('$0,0.00')
                break
            default:
                fiatValue = 0
            }

            /* Return formatted display. */
            return fiatValue
        },

        // NOTE: We use `txAmount` to avoid mutating the parent's (amount) prop.
        txAmount: {
            get: function () {
                return this.currentAmount ? this.currentAmount : this.amount
            },
            set: function (_val) {
                this.currentAmount = _val
            }
        },
    },
    methods: {
        /**
         * Update Amount
         */
        updateAmount(_amount) {
            // console.log('UPDATING AMOUNT', _amount)

            /* Update input. */
            this.txAmount = _amount

            /* Emit to parent. */
            this.$emit('amount-update', _amount)
        },

        /**
         * Select Unit
         *
         * NOTE: The parent must know the unit the amount is entered in (the
         *       send pipeline converts the amount to satoshis with it), so a
         *       unit selection is emitted alongside the amount updates.
         */
        selectUnit(_unit) {
            /* Update selected unit. */
            this.selectedUnit = _unit

            /* Emit to parent. */
            this.$emit('unit-update', _unit)
        },
    },
    created: async function () {
        /* Retrieve market value (in the user's selected fiat currency).
           NOTE: a FAILED ticker fetch must not reject this created hook —
           an unhandled rejection here kills CI runs (the CoinGecko
           rate-limit body parses but has no price → getTicker rethrows)
           and silently breaks the USD hint in real browsers. The History
           created pattern: catch + log, marketValue stays 0 (graceful
           degradation — the amount input works without the fiat hint). */
        try {
            this.marketValue = await this.getTicker('BCH', this.getFiatCurrency)
            console.log('MARKET VALUE', this.marketValue)
        } catch (err) {
            console.error('Market value unavailable:', err) // eslint-disable-line no-console
        }
    },
    beforeUnmount() {
        /* Set flag. */
        // NOTE: This should be triggered on `clickOutside`.
        this.dropdown = false
    }
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): all styling is utilities on the template
 * above; the `::-webkit-outer/inner-spin-button` reset was relocated to
 * @layer base in src/assets/tailwind.css (browser normalization). The
 * on-disk U+00AC quirk documented below is preserved for the record:
 *   nav button:last-child { border-radius: 0 0Â¬ 3px 3px; }
 */
</style>
