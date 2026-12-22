<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { store, closeBackupNotice } from '@/store';
import AboutContent from '@/components/AboutContent.vue';
import AppModal from '@/components/ui/AppModal.vue';
import { Button } from '@/components/ui/button';

const { t } = useI18n();
const appVersion = __APP_VERSION__;
const dontShowAgain = ref(true);

function handleConfirm() {
  closeBackupNotice(dontShowAgain.value);
}
</script>

<template>
  <AppModal
    :open="store.backupNoticeOpen"
    max-width-class="max-w-lg"
    body-class="p-3.5 overflow-y-auto overscroll-contain flex-1"
    z-index-class="z-[70]"
    @close="closeBackupNotice(false)"
  >
    <template #header>
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-8 h-8 rounded-lg bg-background flex items-center justify-center shrink-0 border border-border">
          <img src="/logo.png" alt="TerraFlora Logo" class="w-6 h-6 object-contain" />
        </div>
        <div class="flex items-center gap-2 min-w-0">
          <h3 class="text-sm font-bold text-foreground truncate">{{ t('common.backupNotice.title') }}</h3>
          <span class="text-[11px] font-mono text-muted-foreground px-1.5 py-0.2 rounded bg-card border border-border shrink-0">
            v{{ appVersion }}
          </span>
        </div>
      </div>
    </template>

    <AboutContent :show-brand="false" :show-downloads="false" :show-credits="false" />

    <template #footer>
      <div class="flex items-center justify-between">
        <label class="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground hover:text-foreground">
          <input
            type="checkbox"
            v-model="dontShowAgain"
            class="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5 cursor-pointer"
          />
          <span>{{ t('common.actions.dontShowAgain') }}</span>
        </label>

        <Button
          variant="default"
          size="sm"
          class="text-xs font-bold bg-primary hover:bg-primary-hover text-white shadow-xs h-8 px-4"
          @click="handleConfirm"
        >
          {{ t('common.actions.gotIt') }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>
