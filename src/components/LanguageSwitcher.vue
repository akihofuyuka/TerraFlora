<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, ChevronDown, Globe } from 'lucide-vue-next';
import {
  SUPPORTED_LOCALES,
  getLocaleDefinition,
  isLocaleLoading,
  setLocale,
  type LocaleCode,
} from '@/i18n';

const { locale, t } = useI18n();
const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const activeDef = computed(() => getLocaleDefinition(String(locale.value)));

function toggle() {
  open.value = !open.value;
}

async function selectLocale(code: LocaleCode) {
  open.value = false;
  if (code === activeDef.value.code) return;
  await setLocale(code);
}

function handleDocumentPointerDown(e: MouseEvent) {
  if (!open.value || !rootRef.value) return;
  if (!rootRef.value.contains(e.target as Node)) {
    open.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (open.value && e.key === 'Escape') {
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentPointerDown);
  document.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocumentPointerDown);
  document.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div ref="rootRef" class="relative shrink-0">
    <button
      type="button"
      class="inline-flex items-center gap-1 h-8 px-2 rounded-lg border border-[#EADFD9] bg-[#FFF7F2] text-[#4A3F3D] hover:bg-[#EFE7E2] text-xs font-semibold transition-colors cursor-pointer select-none disabled:opacity-60"
      :title="t('common.language.label')"
      :aria-label="t('common.language.label')"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :disabled="isLocaleLoading"
      @click="toggle"
    >
      <Globe class="w-3.5 h-3.5 text-[#739CBF] shrink-0" />
      <span class="leading-none">{{ activeDef.shortLabel }}</span>
      <ChevronDown
        class="w-3 h-3 text-[#8E807C] transition-transform duration-150 shrink-0"
        :class="open ? 'rotate-180' : ''"
      />
    </button>

    <div
      v-if="open"
      role="listbox"
      :aria-label="t('common.language.label')"
      class="absolute right-0 mt-1.5 min-w-[200px] max-w-[260px] max-h-[min(60vh,320px)] overflow-y-auto overscroll-contain rounded-xl border border-[#EADFD9] bg-white shadow-lg py-1 z-50"
    >
      <button
        v-for="item in SUPPORTED_LOCALES"
        :key="item.code"
        type="button"
        role="option"
        :aria-selected="item.code === activeDef.code"
        :class="[
          'w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer',
          item.code === activeDef.code
            ? 'bg-[#EEF4F9] text-[#2F658D] font-bold'
            : 'text-[#4A3F3D] hover:bg-[#FFF7F2] font-medium'
        ]"
        @click="selectLocale(item.code)"
      >
        <span class="truncate">{{ item.nativeName }}</span>
        <span class="flex items-center gap-1 shrink-0">
          <span class="text-[10px] font-mono opacity-60">{{ item.code }}</span>
          <Check v-if="item.code === activeDef.code" class="w-3.5 h-3.5 text-[#2F658D]" />
          <span v-else class="w-3.5 h-3.5" aria-hidden="true"></span>
        </span>
      </button>
    </div>
  </div>
</template>
