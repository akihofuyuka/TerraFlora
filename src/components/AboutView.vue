<script setup lang="ts">
import AboutContent from '@/components/AboutContent.vue';
import { Card, CardContent } from '@/components/ui/card';
</script>

<template>
  <div class="flex flex-col gap-3.5 max-w-2xl w-full mx-auto">
    <Card class="bg-white border-[#EADFD9] shadow-sm">
      <CardContent class="p-4 sm:p-6">
        <AboutContent :show-brand="true" :show-downloads="true" :show-credits="true" />
      </CardContent>
    </Card>
  </div>
</template>
