<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { I18nT, useI18n } from 'vue-i18n';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  Folder,
  Globe,
  Heart,
  HelpCircle,
  Home,
  Lock,
  Monitor,
  Palette,
  SlidersHorizontal,
  Smartphone,
  Wand2,
} from 'lucide-vue-next';
import AppModal from '@/components/ui/AppModal.vue';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { setActiveTool, showToast } from '@/store';
import CopyChip from './CopyChip.vue';
import DetectedPathsCard from './DetectedPathsCard.vue';
import GuideIcon from './GuideIcon.vue';
import QuickPathPanel from './QuickPathPanel.vue';
import {
  FAQ_ITEMS,
  PC_PATHS,
  STEP_PROGRESS,
  buildAllPlatformGuideText,
  buildSummaryText,
  copyToClipboard,
  detectDeviceHint,
  getEditionMeta,
  getStepCrumbLabel,
  type DesktopOs,
  type EditionChoice,
  type GoalType,
  type GuideStepId,
  type OsType,
  type PlatformType,
  type WizardState,
} from './guideData';

const { t } = useI18n();
const viewMode = ref<'quick' | 'wizard'>('quick');
const troubleshootOpen = ref(false);
const openFaqId = ref<string>(FAQ_ITEMS[0].id);

const deviceHint = detectDeviceHint();
const selectedPcOs = ref<DesktopOs>(deviceHint.desktopOs);
const iosSaveTab = ref<'import' | 'export' | 'cable'>('import');

function openPlrEditor() {
  setActiveTool('plr');
}

function openWorldTool() {
  setActiveTool('wld');
}

const state = reactive<WizardState>({
  history: ['start'],
  platform: null,
  os: null,
  edition: null,
  goal: null,
  hasDataPerm: null,
});

const currentStep = computed<GuideStepId>(() => state.history[state.history.length - 1]);
const progress = computed(() => STEP_PROGRESS[currentStep.value] ?? 15);
const meta = computed(() => getEditionMeta(state.edition));
const isFinalStep = computed(
  () => currentStep.value === 'pc_final' || currentStep.value === 'android_final' || currentStep.value === 'ios_final'
);
const activePcPath = computed(
  () => PC_PATHS.find((item) => item.os === selectedPcOs.value) ?? PC_PATHS[0]
);

const iosSaveTabs = computed(() => [
  { id: 'import' as const, label: t('guide.wizard.iosFinal.tabImport') },
  { id: 'export' as const, label: t('guide.wizard.iosFinal.tabExport') },
  { id: 'cable' as const, label: t('guide.wizard.iosFinal.tabCable') },
]);

const crumbs = computed(() =>
  state.history.map((id, idx) => ({
    id,
    idx,
    isLast: idx === state.history.length - 1,
    label: getStepCrumbLabel(id, state),
  }))
);

function goTo(stepId: GuideStepId) {
  if (state.history[state.history.length - 1] !== stepId) {
    state.history.push(stepId);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goBack() {
  if (state.history.length > 1) {
    state.history.pop();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function jumpToHistoryIndex(index: number) {
  if (index >= 0 && index < state.history.length - 1) {
    state.history = state.history.slice(0, index + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function resetWizard() {
  state.history = ['start'];
  state.platform = null;
  state.os = null;
  state.edition = null;
  state.goal = null;
  state.hasDataPerm = null;
  showToast(t('guide.wizard.resetToast'));
}

function selectPlatform(platform: PlatformType, edition?: EditionChoice) {
  state.platform = platform;
  state.edition = edition || null;
  state.os = null;
  state.goal = null;
  state.hasDataPerm = null;
  goTo(platform === 'pc' ? 'pc_goal' : 'select_os');
}

function selectOS(os: OsType) {
  state.os = os;
  state.goal = null;
  state.hasDataPerm = null;
  goTo('select_goal');
}

function selectGoal(goal: GoalType) {
  state.goal = goal;
  state.hasDataPerm = null;
  goTo(state.os === 'android' ? 'android_prep' : 'ios_final');
}

function selectPcGoal(goal: GoalType) {
  state.goal = goal;
  goTo('pc_final');
}

function selectDataPerm(hasPerm: boolean) {
  state.hasDataPerm = hasPerm;
  goTo(hasPerm ? 'android_final' : 'shizuku_guide');
}

async function copySummaryText() {
  const { text, toast } = buildSummaryText(state);
  const ok = await copyToClipboard(text);
  showToast(ok ? toast : t('guide.copy.failed'));
}

async function copyAllGuideText() {
  const { text, toast } = buildAllPlatformGuideText();
  const ok = await copyToClipboard(text);
  showToast(ok ? toast : t('guide.copy.failed'));
}

function toggleFaq(id: string) {
  openFaqId.value = openFaqId.value === id ? '' : id;
}
</script>

<template>
  <div class="flex flex-col gap-3 select-text">
    <!-- 模式切换（默认路径速查，分步向导放右侧） -->
    <nav class="bg-card border border-border rounded-xl p-1.5 grid grid-cols-2 gap-1.5 shadow-2xs select-none">
      <button
        type="button"
        :class="[
          'flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer border',
          viewMode === 'quick'
            ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
            : 'text-foreground font-semibold border-transparent hover:bg-muted/70',
        ]"
        @click="viewMode = 'quick'"
      >
        <GuideIcon :item-id="393" :size="16">
          <Folder class="w-3.5 h-3.5 shrink-0" />
        </GuideIcon>
        <span>{{ t('guide.wizard.quickPaths') }}</span>
      </button>

      <button
        type="button"
        :class="[
          'flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs whitespace-nowrap transition-all duration-150 cursor-pointer border',
          viewMode === 'wizard'
            ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
            : 'text-foreground font-semibold border-transparent hover:bg-muted/70',
        ]"
        @click="viewMode = 'wizard'"
      >
        <GuideIcon :item-id="149" :size="16">
          <Compass class="w-3.5 h-3.5 shrink-0" />
        </GuideIcon>
        <span>{{ t('guide.wizard.stepWizard') }}</span>
      </button>
    </nav>

    <!-- 路径速查视图 -->
    <QuickPathPanel
      v-if="viewMode === 'quick'"
      :device-hint="deviceHint"
      @open-faq="troubleshootOpen = true"
    />

    <!-- 分步向导视图 -->
    <template v-else>
      <Card class="bg-card border-border shadow-sm overflow-hidden">
        <!-- 面包屑与快捷操作 -->
        <div class="px-4 md:px-5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <template v-for="(c, idx) in crumbs" :key="`${c.id}-${idx}`">
              <button
                type="button"
                :disabled="c.isLast"
                :class="[
                  'px-2 py-0.5 rounded-md text-[11px] whitespace-nowrap transition-colors border',
                  c.isLast
                    ? 'bg-info-soft border-info-border text-info-foreground font-bold cursor-default'
                    : 'bg-transparent border-transparent text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer',
                ]"
                @click="!c.isLast && jumpToHistoryIndex(c.idx)"
              >
                {{ c.label }}
              </button>
              <ChevronRight v-if="!c.isLast" class="w-3 h-3 text-[#C7B9B3] shrink-0" />
            </template>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft hover:bg-secondary/40 transition-colors cursor-pointer"
              @click="troubleshootOpen = true"
            >
              <HelpCircle class="w-3 h-3" />
              <span>{{ t('guide.wizard.faq') }}</span>
            </button>
          </div>
        </div>

        <!-- 进度分隔条 -->
        <div class="w-full h-[3px] bg-border/70 overflow-hidden">
          <div
            class="h-full bg-primary transition-all duration-300"
            :style="{ width: `${progress}%` }"
          ></div>
        </div>

        <CardContent class="p-4 md:p-5">
          <!-- Step 1: 平台与版本 -->
          <template v-if="currentStep === 'start'">
          <h2 class="text-base font-bold text-foreground mb-3">
            {{ t('guide.wizard.start.title') }}
          </h2>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPlatform('mobile', 'xd')"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="58" :size="20">
                    <Heart class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.start.mobileXdTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.start.mobileXdDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPlatform('mobile', 'normal')"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="393" :size="20">
                    <Globe class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.start.mobileGlobalTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.start.mobileGlobalDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPlatform('pc')"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="395" :size="20">
                    <Monitor class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.start.pcTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.start.pcDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>
          </div>
          </template>

          <!-- Step 2 (Mobile): 手机系统 -->
          <template v-else-if="currentStep === 'select_os'">
          <h2 class="text-base font-bold text-foreground mb-3">
            {{ t('guide.wizard.os.title') }}
          </h2>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectOS('android')"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="3124" :size="20">
                    <Smartphone class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.os.androidTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.os.androidDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectOS('ios')"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="4009" :size="20">
                    <Smartphone class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div class="min-w-0">
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.os.iosTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.os.iosDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>
          </div>
          </template>

          <!-- Step 3 (Mobile): 操作目的 -->
          <template v-else-if="currentStep === 'select_goal'">
          <div class="mb-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
              {{ t('guide.wizard.goal.mobileBadge', { edition: meta.name }) }}
            </span>
          </div>
          <h2 class="text-base font-bold text-foreground mb-3.5">
            {{ t('guide.wizard.goal.title') }}
          </h2>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectGoal('save')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="48" :size="20">
                    <Folder class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.goal.saveTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.goal.mobileSaveDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectGoal('editor')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="509" :size="20">
                    <SlidersHorizontal class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.goal.editorTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t(state.os === 'android' ? 'guide.wizard.goal.editorDescAndroid' : 'guide.wizard.goal.editorDescIos') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectGoal('patch')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="4722" :size="20">
                    <Wand2 class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground flex items-center flex-wrap gap-1.5">
                    <span>{{ t('guide.wizard.goal.patchTitle') }}</span>
                    <span
                      v-if="state.os !== 'android'"
                      class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-danger-soft text-danger-foreground border border-danger-border"
                    >
                      {{ t('guide.wizard.goal.patchAndroidOnly') }}
                    </span>
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t(state.os === 'android' ? 'guide.wizard.goal.patchDescAndroid' : 'guide.wizard.goal.patchDescIos') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>
          </div>
          </template>

          <!-- Step 2 (PC): 操作目的 -->
          <template v-else-if="currentStep === 'pc_goal'">
          <div class="mb-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
              {{ t('guide.wizard.goal.pcBadge') }}
            </span>
          </div>
          <h2 class="text-base font-bold text-foreground mb-3.5">
            {{ t('guide.wizard.goal.title') }}
          </h2>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPcGoal('save')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="48" :size="20">
                    <Folder class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.goal.saveTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.goal.pcSaveDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPcGoal('editor')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="509" :size="20">
                    <SlidersHorizontal class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.goal.editorTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.goal.pcEditorDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPcGoal('mod')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="757" :size="20">
                    <Wand2 class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.goal.pcModTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.pcGoalModDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectPcGoal('resourcepack')"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="1071" :size="20">
                    <Palette class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.pcGoalResourcePack') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.pcGoalResourcePackDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>
          </div>
          </template>

          <!-- PC Final -->
          <template v-else-if="currentStep === 'pc_final'">
          <template v-if="state.goal === 'editor'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.pcFinal.editorBadge') }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3">
              {{ t('guide.wizard.pcFinal.editorTitle') }}
            </h2>

            <DetectedPathsCard :categories="['saves']" class="mb-3" />

            <!-- 交互式 OS 切换路径卡片 -->
            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft mb-3 flex flex-col gap-2">
              <div class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))]">
                <button
                  v-for="item in PC_PATHS"
                  :key="item.os"
                  type="button"
                  :class="[
                    'px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors cursor-pointer border-b-2 rounded-t-md',
                    selectedPcOs === item.os
                      ? 'border-primary text-info-foreground font-bold'
                      : 'border-transparent text-muted-foreground font-semibold hover:text-foreground',
                  ]"
                  @click="selectedPcOs = item.os"
                >
                  {{ item.label }}
                </button>
              </div>
              <I18nT keypath="guide.wizard.pcFinal.editorPathIntro" tag="div">
                <template #mainMenu>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.mainMenuText') }}</strong>
                </template>
                <template #players>
                  <CopyChip text="Players" />
                </template>
                <template #worlds>
                  <CopyChip text="Worlds" />
                </template>
              </I18nT>
              <template v-if="activePcPath.displayKey">
                <code class="px-2 py-1 rounded-md bg-card border border-border font-mono text-xs text-foreground self-start select-all">{{ t(activePcPath.displayKey) }}</code>
                <div class="text-[11px] text-muted-foreground">
                  {{ t(activePcPath.shortcutKey) }}
                </div>
                <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>{{ t('guide.wizard.pcFinal.winRLabel') }}</span>
                  <CopyChip :text="activePcPath.path" />
                </div>
              </template>
              <template v-else>
                <CopyChip :text="activePcPath.path" />
                <div class="text-[11px] text-muted-foreground">
                  {{ t(activePcPath.shortcutKey) }}
                </div>
              </template>
            </div>

            <div class="p-3.5 rounded-xl bg-background border border-border/80 mb-2.5">
              <div class="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <span class="font-bold text-info-foreground text-sm">
                  {{ t('guide.wizard.pcFinal.method1Title') }}
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  class="bg-card border-info-border text-info-foreground hover:bg-info-soft"
                  @click="openPlrEditor"
                >
                  {{ t('guide.wizard.actions.openEditor') }}
                </Button>
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                <I18nT keypath="guide.wizard.pcFinal.method1Step1" tag="div">
                  <template #charEditor>
                    <strong class="text-foreground">{{ t('guide.wizard.pcFinal.charEditorText') }}</strong>
                  </template>
                  <template #players>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Players</code>
                  </template>
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                </I18nT>
                <I18nT keypath="guide.wizard.pcFinal.method1Step2" tag="div">
                  <template #exportBtn>
                    <strong class="text-foreground">{{ t('guide.wizard.pcFinal.exportBtnText') }}</strong>
                  </template>
                </I18nT>
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-background border border-border/80">
              <div class="font-bold text-foreground text-sm mb-1">
                {{ t('guide.wizard.pcFinal.method2Title') }}
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                {{ t('guide.wizard.pcFinal.method2Desc') }}
              </div>
            </div>

            <div class="mt-3 p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.pcFinal.backupTitle') }}</div>
              <div>{{ t('guide.wizard.pcFinal.backupDesc') }}</div>
            </div>
          </template>

          <template v-else-if="state.goal === 'mod'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.pcFinal.modBadge') }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3.5">
              {{ t('guide.wizard.pcFinal.modTitle') }}
            </h2>

            <DetectedPathsCard :categories="['mods']" class="mb-3" />

            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft mb-3 space-y-2">
              <div class="font-bold text-info-foreground">{{ t('guide.wizard.pcModPathsTitle') }}</div>
              <div>
                <div class="text-[11px] text-foreground-soft mb-1">{{ t('guide.wizard.pcDualPathLocal') }}</div>
                <CopyChip text="Documents\My Games\Terraria\tModLoader\Mods" />
              </div>
              <div>
                <div class="text-[11px] text-foreground-soft mb-1">{{ t('guide.wizard.pcDualPathSteam') }}</div>
                <CopyChip text="<Steam>\steamapps\workshop\content\1281930" />
              </div>
              <div>
                <div class="text-[11px] text-foreground-soft mb-1">{{ t('guide.wizard.pcDualPathTmlInstall') }}</div>
                <CopyChip text="<tModLoader>\steamapps\workshop\content\1281930" />
              </div>
            </div>

            <ol class="flex flex-col gap-2.5 text-xs text-foreground-soft leading-relaxed">
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                <div>{{ t('guide.wizard.pcFinal.modStep1') }}</div>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                <I18nT keypath="guide.wizard.pcFinal.modStep2" tag="div">
                  <template #subscribe>
                    <strong class="text-foreground">{{ t('guide.wizard.pcFinal.subscribeText') }}</strong>
                  </template>
                </I18nT>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">3</span>
                <I18nT keypath="guide.wizard.pcFinal.modStep3" tag="div">
                  <template #tml>
                    <strong class="text-info-foreground">tModLoader</strong>
                  </template>
                  <template #manageMods>
                    <strong class="text-foreground">{{ t('guide.wizard.pcFinal.manageModsText') }}</strong>
                  </template>
                  <template #reloadMods>
                    <strong class="text-foreground">{{ t('guide.wizard.pcFinal.reloadModsText') }}</strong>
                  </template>
                </I18nT>
              </li>
            </ol>

            <div class="mt-3 p-3 rounded-xl bg-info-soft border border-info-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-info-foreground mb-0.5">{{ t('guide.wizard.pcFinal.modTipTitle') }}</div>
              <div>{{ t('guide.wizard.pcFinal.modTipDesc') }}</div>
            </div>
          </template>

          <template v-else-if="state.goal === 'resourcepack'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.pcFinalResourcePackBadge') }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3">
              {{ t('guide.wizard.pcFinalResourcePackTitle') }}
            </h2>

            <DetectedPathsCard :categories="['resourcepacks']" class="mb-3" />

            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft mb-3 space-y-2.5">
              <div class="font-bold text-info-foreground">{{ t('guide.wizard.pcDualPathTitle') }}</div>
              <div>
                <div class="text-[11px] text-foreground-soft mb-1">{{ t('guide.wizard.pcDualPathLocal') }}</div>
                <CopyChip
                  :text="selectedPcOs === 'macos' ? '~/Library/Application Support/Terraria/ResourcePacks' : selectedPcOs === 'linux' ? '~/.local/share/Terraria/ResourcePacks' : 'Documents\\My Games\\Terraria\\ResourcePacks'"
                />
              </div>
              <div>
                <div class="text-[11px] text-foreground-soft mb-1">{{ t('guide.wizard.pcDualPathSteam') }}</div>
                <CopyChip text="<Steam>\steamapps\workshop\content\105600" />
              </div>
            </div>

            <div class="p-3 rounded-xl bg-info-soft border border-info-border text-xs text-foreground-soft leading-relaxed">
              {{ t('guide.wizard.pcFinal.resourcePackDesc') }}
            </div>
          </template>

          <template v-else>
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.pcFinal.saveBadge') }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3">
              {{ t('guide.wizard.pcFinal.saveTitle') }}
            </h2>

            <DetectedPathsCard :categories="['saves']" class="mb-3" />

            <!-- 交互式 OS 切换路径卡片 -->
            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft mb-3 flex flex-col gap-2">
              <div class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))]">
                <button
                  v-for="item in PC_PATHS"
                  :key="item.os"
                  type="button"
                  :class="[
                    'px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors cursor-pointer border-b-2 rounded-t-md',
                    selectedPcOs === item.os
                      ? 'border-primary text-info-foreground font-bold'
                      : 'border-transparent text-muted-foreground font-semibold hover:text-foreground',
                  ]"
                  @click="selectedPcOs = item.os"
                >
                  {{ item.label }}
                </button>
              </div>
              <I18nT keypath="guide.wizard.pcFinal.savePathIntro" tag="div">
                <template #mainMenu>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.mainMenuText') }}</strong>
                </template>
              </I18nT>
              <template v-if="activePcPath.displayKey">
                <code class="px-2 py-1 rounded-md bg-card border border-border font-mono text-xs text-foreground self-start select-all">{{ t(activePcPath.displayKey) }}</code>
                <div class="text-[11px] text-muted-foreground">
                  {{ t(activePcPath.shortcutKey) }}
                </div>
                <div class="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span>{{ t('guide.wizard.pcFinal.winRLabel') }}</span>
                  <CopyChip :text="activePcPath.path" />
                </div>
              </template>
              <template v-else>
                <CopyChip :text="activePcPath.path" />
                <div class="text-[11px] text-muted-foreground">
                  {{ t(activePcPath.shortcutKey) }}
                </div>
              </template>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
              <div class="p-3 rounded-xl bg-background border border-border/80 text-xs">
                <div class="font-bold text-info-foreground mb-1">{{ t('guide.wizard.pcFinal.worldFolderTitle') }}</div>
                <div>{{ t('guide.wizard.pcFinal.folderPrefix') }}<CopyChip text="Worlds" /></div>
                <div class="text-muted-foreground mt-1">{{ t('guide.wizard.pcFinal.worldHint') }}</div>
              </div>
              <div class="p-3 rounded-xl bg-background border border-border/80 text-xs">
                <div class="font-bold text-info-foreground mb-1">{{ t('guide.wizard.pcFinal.playerFolderTitle') }}</div>
                <div>{{ t('guide.wizard.pcFinal.folderPrefix') }}<CopyChip text="Players" /></div>
                <div class="text-muted-foreground mt-1">{{ t('guide.wizard.pcFinal.playerHint') }}</div>
              </div>
            </div>

            <ol class="flex flex-col gap-2 text-xs text-foreground-soft leading-relaxed mb-3">
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[10px] font-bold flex items-center justify-center shrink-0">{{ t('guide.wizard.pcFinal.tagIn') }}</span>
                <div>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.importLabel') }}</strong>
                  {{ t('guide.wizard.pcFinal.importDesc') }}
                </div>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[10px] font-bold flex items-center justify-center shrink-0">{{ t('guide.wizard.pcFinal.tagOut') }}</span>
                <div>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.exportLabel') }}</strong>
                  {{ t('guide.wizard.pcFinal.exportDesc') }}
                </div>
              </li>
            </ol>

            <div class="p-3 rounded-xl bg-info-soft border border-info-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-info-foreground mb-0.5">{{ t('guide.wizard.pcFinal.cloudTitle') }}</div>
              <div>{{ t('guide.wizard.pcFinal.cloudDesc') }}</div>
              <div class="mt-2 pt-2 border-t border-info-border/70 flex items-center justify-between gap-2 flex-wrap">
                <span>{{ t('guide.wizard.pcFinal.xdWorldMismatchHint') }}</span>
                <button
                  type="button"
                  class="font-bold text-info-foreground hover:underline cursor-pointer"
                  @click="openWorldTool"
                >
                  {{ t('guide.wizard.actions.openWorldTool') }}
                </button>
              </div>
            </div>
          </template>
          </template>

          <!-- Android Prep -->
          <template v-else-if="currentStep === 'android_prep'">
          <div class="mb-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
              {{ t('guide.wizard.androidPrep.badge', { edition: meta.name }) }}
            </span>
          </div>
          <h2 class="text-base font-bold text-foreground mb-3.5">
            {{
              t(
                state.goal === 'editor'
                  ? 'guide.wizard.androidPrep.titleEditor'
                  : state.goal === 'save'
                    ? 'guide.wizard.androidPrep.titleSave'
                    : 'guide.wizard.androidPrep.titlePatch'
              )
            }}
          </h2>

          <ol class="flex flex-col gap-2.5 text-xs text-foreground-soft leading-relaxed">
            <li class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
              <I18nT keypath="guide.wizard.androidPrep.step1" tag="div">
                <template #dataDir>
                  <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Android/data</code>
                </template>
                <template #mt>
                  <strong class="text-foreground">{{ t('guide.wizard.androidPrep.mtName') }}</strong>
                </template>
                <template #mtLink>
                  <a class="text-info-foreground border-b border-info-border hover:border-info-foreground" href="https://mt2.cn/download/" target="_blank" rel="noopener">{{ t('guide.wizard.androidPrep.mtLinkText') }}</a>
                </template>
                <template #za>
                  <strong class="text-foreground">{{ t('guide.wizard.androidPrep.zaName') }}</strong>
                </template>
              </I18nT>
            </li>

            <li v-if="state.goal === 'editor'" class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
              <I18nT keypath="guide.wizard.androidPrep.step2Editor" tag="div">
                <template #plr>
                  <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                </template>
              </I18nT>
            </li>
            <li v-else class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
              <div>
                {{ t(state.goal === 'patch' ? 'guide.wizard.androidPrep.step2Patch' : 'guide.wizard.androidPrep.step2Save') }}
              </div>
            </li>
          </ol>

          <div
            v-if="state.goal !== 'editor'"
            class="mt-3 p-3 rounded-xl bg-info-soft border border-info-border text-xs text-foreground-soft leading-relaxed"
          >
            <div class="font-bold text-info-foreground mb-0.5">{{ t('guide.wizard.androidPrep.dualPaneTitle') }}</div>
            <I18nT keypath="guide.wizard.androidPrep.dualPaneDesc" tag="div">
              <template #dataDir>
                <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Android/data</code>
              </template>
            </I18nT>
          </div>
          <div
            v-else
            class="mt-3 p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed"
          >
            <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.androidPrep.permTipTitle') }}</div>
            <div>{{ t('guide.wizard.androidPrep.permTipDesc') }}</div>
          </div>

          <Button
            class="w-full mt-3.5 h-9 bg-primary hover:bg-primary-hover text-white font-semibold text-xs gap-2"
            @click="goTo('android_check_perm')"
          >
            <span>{{ t('guide.wizard.androidPrep.nextBtn') }}</span>
            <ArrowRight class="w-4 h-4" />
          </Button>
          </template>

          <!-- Android Permission Check -->
          <template v-else-if="currentStep === 'android_check_perm'">
          <div class="mb-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
              {{ t('guide.wizard.androidPerm.badge') }}
            </span>
          </div>
          <h2 class="text-base font-bold text-foreground mb-1.5">
            {{ t('guide.wizard.androidPerm.title') }}
          </h2>
          <I18nT keypath="guide.wizard.androidPerm.desc" tag="p" class="text-xs text-muted-foreground mb-3">
            <template #otherPane>
              <strong>{{ t('guide.wizard.androidPerm.otherPaneText') }}</strong>
            </template>
            <template #android>
              <CopyChip text="Android" />
            </template>
            <template #data>
              <CopyChip text="data" />
            </template>
          </I18nT>

          <div class="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed">
            <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.androidPerm.folderNoteTitle') }}</div>
            <I18nT keypath="guide.wizard.androidPerm.folderNoteDesc" tag="div">
              <template #dotAndroid>
                <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.Android</code>
              </template>
              <template #android>
                <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Android</code>
              </template>
              <template #plainAndroid>
                <strong>Android</strong>
              </template>
            </I18nT>
          </div>

          <p class="font-bold text-foreground text-xs mt-3.5 mb-2">
            {{ t('guide.wizard.androidPerm.question') }}
          </p>

          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectDataPerm(true)"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="327" :size="20">
                    <Check class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.androidPerm.okTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.androidPerm.okDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>

            <button
              type="button"
              class="w-full text-left p-3.5 rounded-xl bg-background border border-border hover:bg-secondary/40 hover:border-highlight flex items-center justify-between gap-3 transition-all active:scale-[0.99] cursor-pointer"
              @click="selectDataPerm(false)"
            >
              <div class="flex items-center gap-3">
                <div class="w-9 h-9 rounded-lg bg-muted border border-border flex items-center justify-center text-foreground-soft shrink-0">
                  <GuideIcon :item-id="329" :size="20">
                    <Lock class="w-[18px] h-[18px]" />
                  </GuideIcon>
                </div>
                <div>
                  <div class="text-sm font-bold text-foreground">
                    {{ t('guide.wizard.androidPerm.deniedTitle') }}
                  </div>
                  <div class="text-xs text-muted-foreground mt-0.5">
                    {{ t('guide.wizard.androidPerm.deniedDesc') }}
                  </div>
                </div>
              </div>
              <ChevronRight class="w-4 h-4 text-ink-subtle shrink-0" />
            </button>
          </div>
          </template>

          <!-- Shizuku Guide -->
          <template v-else-if="currentStep === 'shizuku_guide'">
          <div class="mb-2">
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
              {{ t('guide.wizard.shizuku.badge') }}
            </span>
          </div>
          <h2 class="text-base font-bold text-foreground mb-3">
            {{ t('guide.wizard.shizuku.title') }}
          </h2>

          <div class="p-3 rounded-xl bg-background border border-border/80 text-xs mb-3 flex flex-col gap-2">
            <div class="text-muted-foreground">
              {{ t('guide.wizard.shizuku.wirelessDesc') }}
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <a
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-white font-semibold hover:bg-primary-hover transition-colors"
                :href="t('guide.wizard.shizuku.guideUrl')"
                target="_blank"
                rel="noopener"
              >
                <span>{{ t('guide.wizard.shizuku.guideBtn') }}</span>
              </a>
              <a
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-card border border-border text-foreground font-semibold hover:bg-secondary/40 transition-colors"
                :href="t('guide.wizard.shizuku.downloadUrl')"
                target="_blank"
                rel="noopener"
              >
                <span>{{ t('guide.wizard.shizuku.downloadBtn') }}</span>
              </a>
            </div>
          </div>

          <ol class="flex flex-col gap-2.5 text-xs text-foreground-soft leading-relaxed">
            <li class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
              <I18nT keypath="guide.wizard.shizuku.step1" tag="div">
                <template #status>
                  <strong class="text-info-foreground">{{ t('guide.wizard.shizuku.statusText') }}</strong>
                </template>
              </I18nT>
            </li>
            <li class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
              <I18nT keypath="guide.wizard.shizuku.step2" tag="div">
                <template #mt>
                  <strong class="text-foreground">{{ t('guide.wizard.shizuku.mtName') }}</strong>
                </template>
              </I18nT>
            </li>
            <li class="flex items-start gap-2.5">
              <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">3</span>
              <I18nT keypath="guide.wizard.shizuku.step3" tag="div">
                <template #forceClose>
                  <strong class="text-danger-foreground">{{ t('guide.wizard.shizuku.forceCloseText') }}</strong>
                </template>
                <template #android>
                  <CopyChip text="Android" />
                </template>
                <template #data>
                  <CopyChip text="data" />
                </template>
              </I18nT>
            </li>
          </ol>

          <Button
            class="w-full mt-3.5 h-9 bg-primary hover:bg-primary-hover text-white font-semibold text-xs gap-2"
            @click="goTo('android_final')"
          >
            <span>{{ t('guide.wizard.shizuku.nextBtn') }}</span>
            <ArrowRight class="w-4 h-4" />
          </Button>
          </template>

          <!-- Android Final -->
          <template v-else-if="currentStep === 'android_final'">
          <template v-if="state.goal === 'patch'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.androidFinal.patchBadge', { edition: meta.name }) }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-1.5">
              {{ t('guide.wizard.androidFinal.patchTitle') }}
            </h2>

            <DetectedPathsCard
              :categories="['patch']"
              :edition-filter="meta.isXD ? 'xindong' : 'relogic'"
              class="mb-3"
            />
            <p class="text-xs text-muted-foreground mb-3">
              {{ t('guide.wizard.androidFinal.patchOpenData') }}
            </p>

            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs mb-3 flex flex-col gap-1.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <CopyChip text="Android" />
                <span>→</span>
                <CopyChip text="data" />
                <span>→</span>
                <CopyChip :text="meta.androidPkg" />
                <span>→</span>
                <CopyChip text="files" />
                <span>→</span>
                <CopyChip text="il2cpp" />
                <span>→</span>
                <CopyChip text="Metadata" />
              </div>
              <div class="text-[11px] text-muted-foreground">
                {{ t('guide.wizard.androidFinal.patchNoIdHint') }}
              </div>
            </div>

            <ol class="flex flex-col gap-2 text-xs text-foreground-soft leading-relaxed mb-3">
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                <I18nT keypath="guide.wizard.androidFinal.patchStep1" tag="div">
                  <template #metadata>
                    <CopyChip text="Metadata" />
                  </template>
                  <template #dat>
                    <CopyChip text="global-metadata.dat" />
                  </template>
                </I18nT>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                <I18nT keypath="guide.wizard.androidFinal.patchStep2" tag="div">
                  <template #copyMove>
                    <strong class="text-foreground">{{ t('guide.wizard.androidFinal.copyMoveText') }}</strong>
                  </template>
                  <template #replace>
                    <strong class="text-info-foreground">{{ t('guide.wizard.androidFinal.replaceText') }}</strong>
                  </template>
                </I18nT>
              </li>
            </ol>

            <div class="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.androidFinal.crashTitle') }}</div>
              <div>{{ t('guide.wizard.androidFinal.crashDesc') }}</div>
            </div>
          </template>

          <template v-else-if="state.goal === 'editor'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.androidFinal.editorBadge', { edition: meta.name }) }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3">
              {{ t('guide.wizard.androidFinal.editorTitle') }}
            </h2>

            <DetectedPathsCard
              :categories="['saves']"
              :edition-filter="meta.isXD ? 'xindong' : 'relogic'"
              class="mb-3"
            />

            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs mb-3 space-y-1.5">
              <div>
                {{ t('guide.wizard.androidFinal.gamePathLabel') }}
                <CopyChip text="Android" /> → <CopyChip text="data" /> → <CopyChip :text="meta.androidPkg" />
              </div>
              <I18nT
                :keypath="meta.isXD ? 'guide.wizard.androidFinal.xdSubdirDesc' : 'guide.wizard.androidFinal.globalSubdirDesc'"
                tag="div"
                class="text-foreground-soft"
              >
                <template #xdId>
                  <strong class="text-danger-foreground">{{ t('guide.wizard.androidFinal.xdIdLabel') }}</strong>
                </template>
                <template #worlds>
                  <CopyChip :text="meta.worldDir" />
                </template>
                <template #players>
                  <CopyChip :text="meta.playerDir" />
                </template>
              </I18nT>
            </div>

            <div class="p-3.5 rounded-xl bg-background border border-border/80 mb-2.5">
              <div class="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <span class="font-bold text-info-foreground text-sm">
                  {{ t('guide.wizard.androidFinal.method1Title') }}
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  class="bg-card border-info-border text-info-foreground hover:bg-info-soft"
                  @click="openPlrEditor"
                >
                  {{ t('guide.wizard.actions.openEditor') }}
                </Button>
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                <I18nT keypath="guide.wizard.androidFinal.method1Step1" tag="div">
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                  <template #download>
                    <CopyChip text="Download" />
                  </template>
                </I18nT>
                <I18nT keypath="guide.wizard.androidFinal.method1Step2" tag="div">
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                  <template #playerDir>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">{{ meta.playerDir }}</code>
                  </template>
                </I18nT>
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-background border border-border/80">
              <div class="font-bold text-foreground text-sm mb-1">
                {{ t('guide.wizard.androidFinal.method2Title') }}
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                {{ t('guide.wizard.androidFinal.method2Desc') }}
              </div>
            </div>
          </template>

          <template v-else>
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.androidFinal.saveBadge', { edition: meta.name }) }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-1.5">
              {{ t('guide.wizard.androidFinal.saveTitle') }}
            </h2>

            <DetectedPathsCard
              :categories="['saves']"
              :edition-filter="meta.isXD ? 'xindong' : 'relogic'"
              class="mb-3"
            />
            <p class="text-xs text-muted-foreground mb-3">
              {{ t('guide.wizard.androidFinal.openDataHint') }}
            </p>

            <div class="p-3 rounded-xl bg-background border border-border/80 text-xs mb-3 space-y-1.5">
              <div>
                {{ t('guide.wizard.androidFinal.step1Pkg') }} <CopyChip :text="meta.androidPkg" />
              </div>
              <I18nT
                :keypath="meta.isXD ? 'guide.wizard.androidFinal.step2Xd' : 'guide.wizard.androidFinal.step2Global'"
                tag="div"
              >
                <template #xdId>
                  <strong class="text-danger-foreground">{{ t('guide.wizard.androidFinal.xdIdShort') }}</strong>
                </template>
                <template #worlds>
                  <CopyChip text="Worlds" />
                </template>
                <template #players>
                  <CopyChip text="Players" />
                </template>
              </I18nT>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
              <div class="p-3 rounded-xl bg-background border border-border/80 text-xs">
                <div class="font-bold text-info-foreground mb-1">{{ t('guide.wizard.androidFinal.worldFolderTitle') }}</div>
                <div>{{ t('guide.wizard.androidFinal.folderPrefix') }}<CopyChip :text="meta.worldDir" /></div>
                <div class="text-muted-foreground mt-1">{{ t('guide.wizard.androidFinal.worldHint') }}</div>
              </div>
              <div class="p-3 rounded-xl bg-background border border-border/80 text-xs">
                <div class="font-bold text-info-foreground mb-1">{{ t('guide.wizard.androidFinal.playerFolderTitle') }}</div>
                <div>{{ t('guide.wizard.androidFinal.folderPrefix') }}<CopyChip :text="meta.playerDir" /></div>
                <div class="text-muted-foreground mt-1">{{ t('guide.wizard.androidFinal.playerHint') }}</div>
              </div>
            </div>

            <ol class="flex flex-col gap-2 text-xs text-foreground-soft leading-relaxed mb-3">
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[10px] font-bold flex items-center justify-center shrink-0">{{ t('guide.wizard.pcFinal.tagIn') }}</span>
                <div>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.importLabel') }}</strong>
                  {{ t('guide.wizard.androidFinal.importDesc', { worldDir: meta.worldDir, playerDir: meta.playerDir }) }}
                </div>
              </li>
              <li class="flex items-start gap-2.5">
                <span class="w-[22px] h-[22px] rounded-full bg-info-soft border border-info-border text-info-foreground text-[10px] font-bold flex items-center justify-center shrink-0">{{ t('guide.wizard.pcFinal.tagOut') }}</span>
                <div>
                  <strong class="text-foreground">{{ t('guide.wizard.pcFinal.exportLabel') }}</strong>
                  {{ t('guide.wizard.androidFinal.exportDesc') }}
                </div>
              </li>
            </ol>

            <div class="p-3 rounded-xl bg-info-soft border border-info-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-info-foreground mb-0.5">
                {{ t(meta.isXD ? 'guide.wizard.androidFinal.cloudBackupTitleXd' : 'guide.wizard.androidFinal.cloudBackupTitleGlobal') }}
              </div>
              <div>
                <template v-if="meta.isXD">
                  <I18nT keypath="guide.wizard.androidFinal.xdCloudRule" tag="span">
                    <template #downloadLocal>
                      <strong>{{ t('guide.wizard.androidFinal.downloadLocalText') }}</strong>
                    </template>
                  </I18nT>
                  <br />
                </template>
                <span v-if="meta.isXD">② </span>
                <I18nT keypath="guide.wizard.androidFinal.bakRule" tag="span">
                  <template #bakExt>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.bak / .bak2</code>
                  </template>
                </I18nT>
              </div>
              <div class="mt-2 pt-2 border-t border-info-border/70 flex items-center justify-between gap-2 flex-wrap">
                <span>{{ t('guide.wizard.actions.worldMismatchHint') }}</span>
                <button
                  type="button"
                  class="font-bold text-info-foreground hover:underline cursor-pointer"
                  @click="openWorldTool"
                >
                  {{ t('guide.wizard.actions.openWorldTool') }}
                </button>
              </div>
            </div>
          </template>
          </template>

          <!-- iOS Final -->
          <template v-else-if="currentStep === 'ios_final'">
          <template v-if="state.goal === 'patch'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-danger-soft border border-danger-border text-danger-foreground">
                {{ t('guide.wizard.iosFinal.patchBadge') }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-1.5">
              {{ t('guide.wizard.iosFinal.patchTitle') }}
            </h2>
            <p class="text-xs text-foreground-soft mb-3 leading-relaxed">
              {{ t('guide.wizard.iosFinal.patchDesc') }}
            </p>

            <div class="p-3.5 rounded-xl bg-background border border-border/80 mb-3">
              <div class="font-bold text-info-foreground text-sm mb-1.5">
                {{ t('guide.wizard.iosFinal.altTitle') }}
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                <I18nT keypath="guide.wizard.iosFinal.altStep1" tag="div">
                  <template #title>
                    <strong class="text-foreground">{{ t('guide.wizard.iosFinal.altStep1Title') }}</strong>
                  </template>
                  <template #wld>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.wld</code>
                  </template>
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                </I18nT>
                <I18nT keypath="guide.wizard.iosFinal.altStep2" tag="div">
                  <template #title>
                    <strong class="text-foreground">{{ t('guide.wizard.iosFinal.altStep2Title') }}</strong>
                  </template>
                </I18nT>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <Button class="bg-primary hover:bg-primary-hover text-white text-xs font-semibold h-9" @click="selectGoal('save')">
                {{ t('guide.wizard.iosFinal.btnSaveGuide') }}
              </Button>
              <Button variant="secondary" class="bg-secondary/70 hover:bg-secondary text-foreground border border-border text-xs font-semibold h-9" @click="selectGoal('editor')">
                {{ t('guide.wizard.iosFinal.btnEditorGuide') }}
              </Button>
            </div>
          </template>

          <template v-else-if="state.goal === 'editor'">
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.iosFinal.editorBadge', { edition: meta.name }) }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-3">
              {{ t('guide.wizard.iosFinal.editorTitle') }}
            </h2>

            <div class="p-3.5 rounded-xl bg-background border border-border/80 mb-2.5">
              <div class="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <span class="font-bold text-info-foreground text-sm">
                  {{ t('guide.wizard.iosFinal.method1Title') }}
                </span>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border">
                  {{ t('guide.wizard.iosFinal.recommendedBadge') }}
                </span>
              </div>
              <div class="text-xs text-foreground-soft leading-relaxed">
                <I18nT keypath="guide.wizard.iosFinal.method1Step1" tag="div">
                  <template #path>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">{{ t(meta.isXD ? 'guide.wizard.iosFinal.xdPlayersPath' : 'guide.wizard.iosFinal.globalPlayersPath') }}</code>
                  </template>
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                </I18nT>
                <I18nT keypath="guide.wizard.iosFinal.method1Step2" tag="div">
                  <template #plr>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code>
                  </template>
                </I18nT>
              </div>
              <Button
                variant="outline"
                size="xs"
                class="mt-2.5 bg-card border-info-border text-info-foreground hover:bg-info-soft"
                @click="openPlrEditor"
              >
                {{ t('guide.wizard.actions.openEditor') }}
              </Button>
            </div>

            <div class="p-3.5 rounded-xl bg-background border border-border/80 mb-3">
              <div class="font-bold text-foreground text-sm mb-1">
                {{ t('guide.wizard.iosFinal.method2Title') }}
              </div>
              <div class="text-xs text-muted-foreground leading-relaxed">
                {{ t('guide.wizard.iosFinal.method2Desc') }}
              </div>
            </div>

            <div class="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.iosFinal.backupTitle') }}</div>
              <div>{{ t('guide.wizard.iosFinal.backupDesc') }}</div>
            </div>
          </template>

          <template v-else>
            <div class="mb-2">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-background border border-border text-foreground-soft">
                {{ t('guide.wizard.iosFinal.saveBadge', { edition: meta.name }) }}
              </span>
            </div>
            <h2 class="text-base font-bold text-foreground mb-2.5">
              {{ t('guide.wizard.iosFinal.saveTitle') }}
            </h2>

            <!-- 方式切换 -->
            <div class="flex items-center gap-1 shadow-[inset_0_-1px_0_0_rgb(var(--tf-border))] mb-3 overflow-x-auto no-scrollbar">
              <button
                v-for="tab in iosSaveTabs"
                :key="tab.id"
                type="button"
                :class="[
                  'px-3 py-2 text-xs whitespace-nowrap transition-colors cursor-pointer border-b-2 rounded-t-md',
                  iosSaveTab === tab.id
                    ? 'border-primary text-info-foreground font-bold'
                    : 'border-transparent text-muted-foreground font-semibold hover:text-foreground',
                ]"
                @click="iosSaveTab = tab.id"
              >
                {{ tab.label }}
              </button>
            </div>

            <div v-if="iosSaveTab === 'import'" class="p-3.5 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft leading-relaxed mb-3">
              <I18nT keypath="guide.wizard.iosFinal.importStep1" tag="div">
                <template #wld><CopyChip text=".wld" /></template>
                <template #plr><CopyChip text=".plr" /></template>
                <template #saveFiles><strong class="text-info-foreground">{{ t('guide.wizard.iosFinal.saveFilesText') }}</strong></template>
              </I18nT>
              <I18nT
                :keypath="meta.isXD ? 'guide.wizard.iosFinal.importStep2Xd' : 'guide.wizard.iosFinal.importStep2Global'"
                tag="div"
              >
                <template #browse><strong class="text-foreground">{{ t('guide.wizard.iosFinal.browseText') }}</strong></template>
                <template #onMyIphone><strong class="text-foreground">{{ t('guide.wizard.iosFinal.onMyIphoneText') }}</strong></template>
                <template #appName>
                  <strong class="text-info-foreground">{{ meta.isXD ? t('guide.wizard.iosFinal.xdAppNameText') : 'Terraria' }}</strong>
                </template>
                <template #xdId>
                  <strong class="text-danger-foreground">{{ t('guide.wizard.iosFinal.xdIdText') }}</strong>
                </template>
              </I18nT>
              <I18nT keypath="guide.wizard.iosFinal.importStep3" tag="div">
                <template #worlds><CopyChip text="Worlds" /></template>
                <template #players><CopyChip text="Players" /></template>
              </I18nT>
            </div>

            <div v-else-if="iosSaveTab === 'export'" class="p-3.5 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft leading-relaxed mb-3">
              <I18nT keypath="guide.wizard.iosFinal.exportDesc" tag="div">
                <template #worlds><code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Worlds</code></template>
                <template #players><code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">Players</code></template>
                <template #wld><code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.wld</code></template>
                <template #plr><code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">.plr</code></template>
              </I18nT>
            </div>

            <div v-else class="p-3.5 rounded-xl bg-background border border-border/80 text-xs text-foreground-soft leading-relaxed mb-3">
              <I18nT keypath="guide.wizard.iosFinal.cableStep1" tag="div">
                <template #trust><strong class="text-foreground">{{ t('guide.wizard.iosFinal.trustText') }}</strong></template>
              </I18nT>
              <div>{{ t('guide.wizard.iosFinal.cableStep2') }}</div>
              <I18nT keypath="guide.wizard.iosFinal.cableStep3" tag="div">
                <template #terraria><strong class="text-info-foreground">Terraria</strong></template>
                <template #xdSuffix>
                  <template v-if="meta.isXD">{{ t('guide.wizard.iosFinal.cableXdSuffix') }}</template>
                </template>
                <template #wld><CopyChip text=".wld" /></template>
                <template #worlds><CopyChip text="Worlds" /></template>
                <template #plr><CopyChip text=".plr" /></template>
                <template #players><CopyChip text="Players" /></template>
              </I18nT>
            </div>

            <div class="p-3 rounded-xl bg-danger-soft border border-danger-border text-xs text-foreground-soft leading-relaxed">
              <div class="font-bold text-danger-foreground mb-0.5">{{ t('guide.wizard.iosFinal.noticeTitle') }}</div>
              <div>
                <template v-if="meta.isXD">
                  <I18nT keypath="guide.wizard.iosFinal.xdCloudRule" tag="span">
                    <template #downloadLocal>
                      <strong>{{ t('guide.wizard.iosFinal.downloadLocalText') }}</strong>
                    </template>
                  </I18nT>
                  <br />
                </template>
                <span v-if="meta.isXD">② </span>
                <I18nT keypath="guide.wizard.iosFinal.oldSavesRule" tag="span">
                  <template #oldSaves>
                    <code class="px-1 py-0.5 bg-card rounded border border-border text-[11px]">OldSaves</code>
                  </template>
                </I18nT>
              </div>
              <div class="mt-2 pt-2 border-t border-danger-border/80 flex items-center justify-between gap-2 flex-wrap">
                <span>{{ t('guide.wizard.actions.worldMismatchHint') }}</span>
                <button
                  type="button"
                  class="font-bold text-info-foreground hover:underline cursor-pointer"
                  @click="openWorldTool"
                >
                  {{ t('guide.wizard.actions.openWorldTool') }}
                </button>
              </div>
            </div>
          </template>
          </template>
        </CardContent>
      </Card>

      <!-- 底部操作栏：完成具体路线后提供复制纯文字教程 -->
      <div v-if="state.history.length > 1" class="flex items-center gap-2">
        <Button
          variant="outline"
          class="flex-1 bg-card border-border text-foreground hover:bg-secondary/40 text-xs font-semibold h-9 gap-1.5"
          @click="goBack"
        >
          <ArrowLeft class="w-3.5 h-3.5" />
          <span>{{ t('guide.wizard.actions.back') }}</span>
        </Button>

        <Button
          v-if="isFinalStep"
          variant="default"
          class="bg-primary hover:bg-primary-hover text-white text-xs font-semibold h-9 px-3.5 gap-1.5"
          @click="copySummaryText"
        >
          <Copy class="w-3.5 h-3.5" />
          <span>{{ t('guide.wizard.actions.copyGuide') }}</span>
        </Button>

        <Button
          variant="outline"
          class="bg-card border-border text-muted-foreground hover:text-foreground hover:bg-secondary/40 text-xs font-semibold h-9 px-3 gap-1.5"
          @click="resetWizard"
        >
          <Home class="w-3.5 h-3.5" />
          <span>{{ t('guide.wizard.actions.restart') }}</span>
        </Button>
      </div>
    </template>

    <!-- 完整文字教程导出栏（仅向导模式下显示） -->
    <div
      v-if="viewMode === 'wizard' && !isFinalStep"
      class="bg-card border border-border rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-2xs"
    >
      <span class="text-xs text-muted-foreground">
        {{ t('guide.wizard.actions.shareBarHint') }}
      </span>
      <Button
        variant="outline"
        size="sm"
        class="h-8 px-3 text-xs font-semibold bg-background border-border text-foreground hover:bg-secondary/45 gap-1.5 shrink-0"
        @click="copyAllGuideText"
      >
        <Copy class="w-3.5 h-3.5 text-primary" />
        <span>{{ t('guide.wizard.actions.copyGuide') }}</span>
      </Button>
    </div>

    <!-- 常见排查手风琴弹窗 -->
    <AppModal
      :open="troubleshootOpen"
      :title="t('guide.wizard.actions.faqTitle')"
      max-width-class="max-w-lg"
      body-class="p-3.5 overflow-y-auto flex-1 flex flex-col gap-2 text-xs text-foreground-soft leading-relaxed"
      z-index-class="z-[70]"
      @close="troubleshootOpen = false"
    >
      <div
        v-for="(item, idx) in FAQ_ITEMS"
        :key="item.id"
        class="rounded-xl bg-background border border-border overflow-hidden"
      >
        <button
          type="button"
          class="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left font-bold text-foreground hover:bg-secondary/30 transition-colors cursor-pointer"
          @click="toggleFaq(item.id)"
        >
          <span>{{ idx + 1 }}. {{ t(item.titleKey) }}</span>
          <ChevronDown
            :class="[
              'w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-150',
              openFaqId === item.id ? 'rotate-180 text-info-foreground' : '',
            ]"
          />
        </button>
        <div
          v-if="openFaqId === item.id"
          class="px-3 pb-3 pt-1 border-t border-border/60 whitespace-pre-line text-foreground-soft"
        >
          {{ t(item.bodyKey) }}
        </div>
      </div>
    </AppModal>
  </div>
</template>
