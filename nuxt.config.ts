export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@nuxt/ui'],
  // Client-rendered SPA: the session comes from the device (localStorage).
  ssr: false,
  // Follow the device theme.
  colorMode: { preference: 'system', fallback: 'dark' },
  icon: { serverBundle: { collections: ['lucide'] } },
  // Public Sans is downloaded at build time and served from this app, no runtime Google requests.
  fonts: { families: [{ name: 'Public Sans', weights: [400, 600, 700, 800], global: true }] },
  app: {
    head: {
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover' }]
    }
  },
  css: ['~/assets/css/main.css'],
  devtools: { enabled: false },
  nitro: {
    experimental: { websocket: true }
  },
  runtimeConfig: {
    // Server only, set through NUXT_* environment variables (see .env.example).
    openclawNativeUrl: '',
    openclawNativeToken: '',
    openclawClawkeeperUrl: '',
    openclawClawkeeperToken: '',
    maxSessionsPerDeployment: 20,
    public: {
      // Public student URL encoded in the presenter QR code.
      siteUrl: 'http://localhost:3000'
    }
  }
})
