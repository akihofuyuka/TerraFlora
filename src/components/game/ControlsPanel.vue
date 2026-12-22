<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Upload, X } from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  setInputProfilesState,
  setMobileLayoutState,
  showToast,
  store,
  touchInputProfiles,
} from '@/store';
import {
  formatXnaKeyLabel,
  getProfileKeybinds,
  getSelectedInputProfile,
  keyboardCodeToXnaKey,
  listInputProfileNames,
  mouseButtonToXnaKey,
  parseInputProfiles,
  setProfileKeybind,
  setSelectedInputProfile,
} from '@/core/inputProfiles';
import { readMobileLayoutText, type GameRootSource } from '@/platform/gameRoot';

const props = defineProps<{
  source: GameRootSource | null;
}>();

const { t, locale } = useI18n();

const fileInputRef = ref<HTMLInputElement | null>(null);
const mobileInputRef = ref<HTMLInputElement | null>(null);
const listeningAction = ref<string | null>(null);
let suppressNextRebindClick = false;

const isMobileSource = computed(() => props.source?.platformHint === 'mobile' && !store.inputProfiles);

const profileNames = computed(() => {
  void store.inputProfilesVersion;
  return store.inputProfiles ? listInputProfileNames(store.inputProfiles) : [];
});

const selectedProfile = computed(() => {
  void store.inputProfilesVersion;
  return store.inputProfiles ? getSelectedInputProfile(store.inputProfiles) : '';
});

const keybinds = computed(() => {
  void store.inputProfilesVersion;
  if (!store.inputProfiles || !selectedProfile.value) return [];
  return getProfileKeybinds(store.inputProfiles, selectedProfile.value);
});

function actionLabel(action: string): string {
  const key = `common.gameConfig.keybinds.${action}`;
  const translated = t(key);
  return translated === key ? action : translated;
}

function profileDisplayName(name: string): string {
  const map: Record<string, string> = {
    Custom: t('common.gameConfig.profiles.Custom'),
    "Redigit's Pick": t('common.gameConfig.profiles.Redigit'),
    "Yoraiz0r's Pick": t('common.gameConfig.profiles.Yoraiz0r'),
    'Console (Playstation)': t('common.gameConfig.profiles.Playstation'),
    'Console (Xbox)': t('common.gameConfig.profiles.Xbox'),
  };
  return map[name] ?? name;
}

function onSelectProfile(name: string) {
  if (!store.inputProfiles) return;
  listeningAction.value = null;
  setSelectedInputProfile(store.inputProfiles, name);
  touchInputProfiles();
}

function startRebind(action: string) {
  if (suppressNextRebindClick) {
    suppressNextRebindClick = false;
    return;
  }
  listeningAction.value = listeningAction.value === action ? null : action;
}

function clearKeybind(action: string) {
  if (!store.inputProfiles || !selectedProfile.value) return;
  setProfileKeybind(store.inputProfiles, selectedProfile.value, action, []);
  if (listeningAction.value === action) listeningAction.value = null;
  touchInputProfiles();
}

function onGlobalKeyDown(e: KeyboardEvent) {
  if (!listeningAction.value || !store.inputProfiles || !selectedProfile.value) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.code === 'Escape') {
    listeningAction.value = null;
    return;
  }
  const xna = keyboardCodeToXnaKey(e.code);
  if (!xna) return;
  setProfileKeybind(store.inputProfiles, selectedProfile.value, listeningAction.value, [xna]);
  listeningAction.value = null;
  touchInputProfiles();
}

function onGlobalMouseDown(e: MouseEvent) {
  if (!listeningAction.value || !store.inputProfiles || !selectedProfile.value) return;
  const target = e.target as HTMLElement | null;
  const onActiveBtn = Boolean(target?.closest('[data-rebind-active]'));
  if (!onActiveBtn) {
    // Clicking outside the active rebind button cancels listening (and allows clicking another rebind button cleanly)
    if (e.button === 0) {
      listeningAction.value = null;
    }
    return;
  }
  const xna = mouseButtonToXnaKey(e.button);
  if (!xna) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.button === 0) suppressNextRebindClick = true;
  setProfileKeybind(store.inputProfiles, selectedProfile.value, listeningAction.value, [xna]);
  listeningAction.value = null;
  touchInputProfiles();
}

async function importJsonFile(e: Event, onLoaded: (text: string, fileName: string) => void) {
  const input = e.target as HTMLInputElement;
  const picked = input.files?.[0];
  input.value = '';
  if (!picked) return;
  try {
    onLoaded(await picked.text(), picked.name);
    showToast(t('common.gameConfig.loadedSingleFileToast', { name: picked.name }));
  } catch (err: unknown) {
    showToast(
      t('common.gameConfig.extras.parseFailedToast', {
        name: picked.name,
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }
}

function onImportInputProfiles(e: Event) {
  void importJsonFile(e, (text, fileName) => {
    setInputProfilesState(parseInputProfiles(text), {
      fileName: fileName || 'input profiles.json',
      source: props.source,
    });
    if (props.source) touchInputProfiles();
  });
}

async function selectMobileLayoutKind(kind: 'virtualControls' | 'interfaceProfiles') {
  if (!props.source) {
    setMobileLayoutState(null, { kind, source: null });
    return;
  }
  try {
    const res = await readMobileLayoutText(props.source, kind);
    setMobileLayoutState(res.text, { kind, source: props.source, modified: false });
  } catch {
    setMobileLayoutState(null, { kind, source: props.source, modified: false });
  }
}

function onImportMobileLayout(e: Event) {
  void importJsonFile(e, (text) => {
    JSON.parse(text.replace(/^\uFEFF/, ''));
    setMobileLayoutState(text, {
      kind: store.mobileLayoutKind,
      source: props.source,
      modified: true,
    });
  });
}

function formatKb(text: string | null): string {
  if (!text) return '—';
  return `${(new TextEncoder().encode(text).length / 1024).toFixed(1)} KB`;
}

function onGlobalContextMenu(e: MouseEvent) {
  if (!listeningAction.value) return;
  e.preventDefault();
  e.stopPropagation();
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeyDown, true);
  window.addEventListener('mousedown', onGlobalMouseDown, true);
  window.addEventListener('contextmenu', onGlobalContextMenu, true);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeyDown, true);
  window.removeEventListener('mousedown', onGlobalMouseDown, true);
  window.removeEventListener('contextmenu', onGlobalContextMenu, true);
});

watch(
  () => props.source,
  () => {
    listeningAction.value = null;
  }
);
</script>

<template>
  <Card class="bg-card border-border shadow-sm">
    <input ref="fileInputRef" type="file" accept=".json" class="hidden" @change="onImportInputProfiles" />
    <input ref="mobileInputRef" type="file" accept=".json" class="hidden" @change="onImportMobileLayout" />

    <!-- 移动端：触屏按键布局 / 界面方案切换（统一走顶栏保存写回与导出） -->
    <template v-if="isMobileSource">
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-2">
          <span :style="getItemSpriteStyle(3611, 14)"></span>
          <span>{{ t('common.gameConfig.extras.mobileLayoutsTitle') }}</span>
        </CardTitle>
        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
          @click="mobileInputRef?.click()"
        >
          <Upload class="w-3 h-3" />
          <span>{{ t('common.gameConfig.extras.import') }}</span>
        </Button>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div class="p-2.5 rounded-xl bg-background border border-border/80 flex items-center gap-1.5 flex-wrap">
          <button
            v-for="opt in [
              { kind: 'virtualControls' as const, label: t('common.gameConfig.extras.virtualControls') },
              { kind: 'interfaceProfiles' as const, label: t('common.gameConfig.extras.interfaceProfiles') },
            ]"
            :key="opt.kind"
            type="button"
            :class="[
              'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
              store.mobileLayoutKind === opt.kind
                ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                : 'bg-card text-foreground border-border font-semibold hover:bg-muted'
            ]"
            @click="selectMobileLayoutKind(opt.kind)"
          >
            {{ opt.label }}
          </button>
        </div>

        <div class="p-3 rounded-xl bg-background border border-border/80">
          <div class="px-3 py-2.5 rounded-lg bg-card border border-border flex items-center justify-between text-xs">
            <div class="flex flex-col gap-0.5">
              <span class="font-semibold text-foreground">{{ store.mobileLayoutFileName }}</span>
              <span class="text-[11px] text-muted-foreground font-mono">
                {{ store.mobileLayoutText ? formatKb(store.mobileLayoutText) : t('common.gameConfig.extras.layoutNotFound') }}
              </span>
            </div>
            <span
              v-if="store.mobileLayoutText"
              class="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border"
            >
              {{ t('common.gameConfig.extras.layoutReady') }}
            </span>
          </div>
        </div>
      </CardContent>
    </template>

    <!-- PC 端：input profiles.json 方案切换 + 全中文化可改键 -->
    <template v-else>
      <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle class="text-xs font-bold text-foreground flex items-center gap-2">
          <span :style="getItemSpriteStyle(3611, 14)"></span>
          <span>{{ t('common.gameConfig.extras.inputProfilesTitle') }}</span>
          <span
            v-if="keybinds.length > 0"
            class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-info-soft text-info-foreground border border-info-border"
          >
            {{ keybinds.length }}
          </span>
        </CardTitle>
        <Button
          variant="outline"
          size="xs"
          class="h-6 text-[11px] px-2 border-border bg-card text-foreground hover:bg-muted gap-1"
          @click="fileInputRef?.click()"
        >
          <Upload class="w-3 h-3" />
          <span>{{ t('common.gameConfig.extras.import') }}</span>
        </Button>
      </CardHeader>

      <CardContent class="p-3 pt-0 flex flex-col gap-3">
        <div
          v-if="!store.inputProfiles"
          class="p-6 rounded-xl bg-background border border-border/80 text-center text-xs text-muted-foreground"
        >
          {{ t('common.gameConfig.extras.inputProfilesEmpty') }}
        </div>

        <template v-else>
          <!-- 方案切换 -->
          <div class="p-2.5 rounded-xl bg-background border border-border/80 flex items-center gap-1.5 flex-wrap">
            <button
              v-for="name in profileNames"
              :key="name"
              type="button"
              :class="[
                'px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer',
                selectedProfile === name
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold shadow-2xs'
                  : 'bg-card text-foreground border-border font-semibold hover:bg-muted'
              ]"
              @click="onSelectProfile(name)"
            >
              {{ profileDisplayName(name) }}
            </button>
          </div>

          <!-- 键位网格（点击按键可重新绑定） -->
          <div class="p-3 rounded-xl bg-background border border-border/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <div
              v-for="kb in keybinds"
              :key="kb.action"
              :class="[
                'flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors',
                listeningAction === kb.action
                  ? 'bg-info-soft/75 border-primary'
                  : 'bg-card border-border'
              ]"
            >
              <span class="text-xs font-medium text-foreground truncate" :title="kb.action">
                {{ actionLabel(kb.action) }}
              </span>

              <div class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-rebind-btn
                  :data-rebind-active="listeningAction === kb.action ? '' : undefined"
                  :class="[
                    'px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer min-w-[56px] text-center',
                    listeningAction === kb.action
                      ? 'bg-primary border-primary text-white animate-pulse'
                      : kb.keys.length > 0
                        ? 'bg-info-soft border-info-border text-info-foreground hover:bg-info-hover'
                        : 'bg-background border-border text-muted-foreground hover:border-info-border hover:text-info-foreground'
                  ]"
                  @click="startRebind(kb.action)"
                >
                  <template v-if="listeningAction === kb.action">
                    {{ t('common.gameConfig.extras.pressAnyKey') }}
                  </template>
                  <template v-else-if="kb.keys.length > 0">
                    {{ kb.keys.map((k) => formatXnaKeyLabel(k, String(locale))).join(' / ') }}
                  </template>
                  <template v-else>
                    {{ t('common.gameConfig.extras.unbound') }}
                  </template>
                </button>
                <button
                  v-if="kb.keys.length > 0 && listeningAction !== kb.action"
                  type="button"
                  class="w-6 h-6 inline-flex items-center justify-center rounded-md text-ink-subtle hover:text-danger-foreground hover:bg-danger-soft cursor-pointer"
                  :title="t('common.gameConfig.extras.clearKeybind')"
                  @click="clearKeybind(kb.action)"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </template>
      </CardContent>
    </template>
  </Card>
</template>
