<template>
    <Popup :active="active" solid>
        <div class="h-full">
            help me!
<!--
            <header
                on:click={() => {
                    active = false
                }}>
                <button>
                    <span>Help</span>
                </button>
                <button class="right">
                    <svg width="15" height="15" xmlns="http://www.w3.org/2000/svg">
                        <path
                            d="M6.279 7.339L.53 1.59a.75.75 0 111.06-1.06L7.34 6.277 13.087.53a.75.75 0 011.06 1.06L8.4 7.34l5.75
                            5.75a.75.75 0 11-1.06 1.06L7.34 8.4l-5.75 5.75a.75.75 0 01-1.061-1.06l5.75-5.75z"
                            fill="#FFF"
                            fill-rule="nonzero" />
                    </svg>
                </button>
            </header>
            <article>
                <h4>About Payment Requests</h4>
                <p>
                    Payment requests are a new way of exchanging IOTA. Simply generate a request and share it with the sender. You can
                    add options such as an amount, the sender's name or a transaction note. To complete a payment request, simply scan
                    the QR or open the link in your browser. We are trialling payment requests as an alternative IOTA payment
                    solution.
                </p>

                <h4>IOTA units</h4>
                <p>IOTAs are typically acquired in multiples of one million, but can be transferred as a single IOTA</p>

                <ul>
                    <li>
                        <strong>Ti</strong>
                        <span>Trillion</span>
                        <span>1 000 000 000 000</span>
                    </li>
                    <li>
                        <strong>Gi</strong>
                        <span>Billion</span>
                        <span>1 000 000 000</span>
                    </li>
                    <li>
                        <strong>Mi</strong>
                        <span>Million</span>
                        <span>1 000 000</span>
                    </li>
                    <li>
                        <strong>Ki</strong>
                        <span>Thousand</span>
                        <span>1000</span>
                    </li>
                    <li>
                        <strong>i</strong>
                        <span>One</span>
                        <span>1</span>
                    </li>
                </ul>
            </article> -->

        </div>
    </Popup>
</template>

<script>
/* Import popup manager. */
import Popup from './Popup'

// import { Animation, Button } from '@/components'

export default {
    components: {
        // Animation,
        // Button,
        Popup,
    },
    props: {
        // showExport: Boolean,
    },
    data: () => {
        return {
            active: null,
            // container: null,
        }
    },
    methods: {
        onConfirm() {
            // showExport = true
            // backupReminder.set(false)
        },

        onDeny() {
            // backupReminder.set(false)
        }
    },
    mounted: function () {
        //
    },
}
</script>

<style scoped>
/*
 * M3 REDESIGN (Tailwind-only): this popup is a dead placeholder (the
 * live template is a single div; the IOTA-era header/article/list below it
 * is commented out); the scoped CSS styled only that dead markup and is
 * removed with it — no scoped CSS remains.
 */
</style>
