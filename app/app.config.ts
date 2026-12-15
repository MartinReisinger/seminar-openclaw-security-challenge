export default defineAppConfig({
  ui: {
    colors: {
      primary: 'neutral',
      neutral: 'neutral'
    },
    // Same rule as the Caseli apps: disabled controls must read as disabled at a glance.
    button: { slots: { base: 'disabled:opacity-30 aria-disabled:opacity-30' } }
  }
})
