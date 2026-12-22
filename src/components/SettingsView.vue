<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Cloud, Globe, Info, SlidersHorizontal } from 'lucide-vue-next';
import { updateState } from '@/platform/updateChecker';
import AboutContent from '@/components/AboutContent.vue';
import LanguageSwitcher from '@/components/LanguageSwitcher.vue';
import BackupRestorePanel from '@/components/settings/BackupRestorePanel.vue';

type SettingsSection = 'general' | 'backup' | 'about';

const { t } = useI18n();
const activeSection = ref<SettingsSection>('general');
const tabRefs = ref<Array<HTMLButtonElement | null>>([]);

const sections = computed(() => [
  { id: 'general' as const, label: t('common.settings.tabs.general'), icon: SlidersHorizontal },
  { id: 'backup' as const, label: t('common.settings.tabs.backup'), icon: Cloud },
  { id: 'about' as const, label: t('common.settings.tabs.about'), icon: Info, dot: updateState.hasUpdate },
]);

function onTabKeydown(e: KeyboardEvent, index: number) {
  const list = sections.value;
  let nextIdx = -1;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    nextIdx = (index + 1) % list.length;
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    nextIdx = (index - 1 + list.length) % list.length;
  } else if (e.key === 'Home') {
    nextIdx = 0;
  } else if (e.key === 'End') {
    nextIdx = list.length - 1;
  }
  if (nextIdx >= 0) {
    e.preventDefault();
    activeSection.value = list[nextIdx].id;
    tabRefs.value[nextIdx]?.focus();
  }
}
</script>

<template>
  <div class="flex flex-col md:flex-row gap-4 items-start">
    <!-- 左侧 / 顶部导航 -->
    <nav role="tablist" class="w-full md:w-48 shrink-0 bg-white rounded-2xl border border-[#EADFD9] shadow-xs p-2 grid grid-cols-3 md:flex md:flex-col gap-1">
      <button
        v-for="(sec, idx) in sections"
        :key="sec.id"
        :id="`settings-tab-${sec.id}`"
        :ref="(el) => { tabRefs[idx] = el as HTMLButtonElement | null; }"
        type="button"
        role="tab"
        :tabindex="activeSection === sec.id ? 0 : -1"
        :aria-selected="activeSection === sec.id"
        :aria-controls="`settings-panel-${sec.id}`"
        :class="[
          'flex items-center justify-center md:justify-start gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer select-none',
          activeSection === sec.id
            ? 'bg-[#739CBF] text-white shadow-2xs'
            : 'text-[#4A3F3D] hover:bg-[#FFF7F2]'
        ]"
        @click="activeSection = sec.id"
        @keydown="onTabKeydown($event, idx)"
      >
        <component :is="sec.icon" class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ sec.label }}</span>
        <span
          v-if="sec.dot"
          :class="[
            'w-1.5 h-1.5 rounded-full bg-[#D96B7B] shrink-0 md:ml-auto',
            activeSection === sec.id ? 'ring-1 ring-white/80' : ''
          ]"
        ></span>
      </button>
    </nav>

    <!-- 右侧内容卡片 -->
    <div
      :id="`settings-panel-${activeSection}`"
      role="tabpanel"
      :aria-labelledby="`settings-tab-${activeSection}`"
      class="flex-1 min-w-0 w-full bg-white rounded-2xl border border-[#EADFD9] shadow-xs p-4 md:p-6"
    >
      <!-- 常规设置 -->
      <div v-if="activeSection === 'general'" class="flex flex-col divide-y divide-[#EADFD9]">
        <section class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <Globe class="w-4 h-4 text-[#739CBF] shrink-0" />
            <h3 class="text-sm font-bold text-[#4A3F3D]">{{ t('common.settings.general.languageTitle') }}</h3>
          </div>
          <LanguageSwitcher />
        </section>
      </div>

      <!-- 备份与恢复 -->
      <BackupRestorePanel v-else-if="activeSection === 'backup'" />

      <!-- 关于 -->
      <AboutContent
        v-else
        :show-brand="true"
        :show-downloads="true"
        :show-credits="true"
      />
    </div>
  </div>
</template>
