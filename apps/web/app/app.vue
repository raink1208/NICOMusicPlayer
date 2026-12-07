<script setup lang="ts">
const config = useRuntimeConfig()
const siteName = config.public.siteName

useHead({
  titleTemplate: (title) => (title ? `${title} | ${siteName}` : siteName),
  script: config.public.cfBeaconToken
    ? [
        {
          src: 'https://static.cloudflareinsights.com/beacon.min.js',
          defer: true,
          'data-cf-beacon': JSON.stringify({ token: config.public.cfBeaconToken }),
        },
      ]
    : [],
})

useSeoMeta({
  ogSiteName: siteName,
  ogType: 'website',
  twitterCard: 'summary_large_image',
})

const auth = useAuthStore()
onMounted(() => {
  auth.fetchMe()
  const route = useRoute()
  if (route.query.login === 'failed') useToastStore().push('ログインに失敗しました', 'error')
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
