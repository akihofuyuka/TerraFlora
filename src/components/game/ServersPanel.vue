<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { setServersState, showToast, store, touchServers } from '@/store';
import { createEmptyServersFile, parseServersDat } from '@/core/serversDat';
import { copyText } from '@/platform/clipboard';
import { getItemSpriteStyle } from '@/utils/sprite';
import type { GameRootSource } from '@/platform/gameRoot';

const props = defineProps<{
  source: GameRootSource | null;
}>();

const { t } = useI18n();

const newName = ref('');
const newIp = ref('');
const newPort = ref(7777);

const editingIdx = ref<number | null>(null);
const editName = ref('');
const editIp = ref('');
const editPort = ref(7777);

const copiedKey = ref<string | null>(null);
const fileInputRef = ref<HTMLInputElement | null>(null);

const file = computed(() => store.servers);
const entries = computed(() => {
  void store.serversVersion;
  return file.value?.entries ?? [];
});

function ensureFile() {
  if (!store.servers) {
    const isMobile = props.source?.platformHint === 'mobile';
    const fileName = isMobile ? 'dedServers.dat' : 'servers.dat';
    setServersState(createEmptyServersFile(329, isMobile ? 'mobile-ded' : 'pc'), {
      fileName,
      relPath: fileName,
      source: props.source,
    });
  }
}

function clampPort(raw: unknown): number {
  return Math.max(1, Math.min(65535, Math.floor(Number(raw) || 7777)));
}

function addServer() {
  const ip = newIp.value.trim();
  if (!ip) return;
  ensureFile();
  const label = newName.value.trim();
  const isMobileDed = store.servers!.format === 'mobile-ded';
  store.servers!.entries.unshift({
    name: label || ip,
    customName: isMobileDed ? label : undefined,
    worldName: isMobileDed ? '' : undefined,
    ip,
    port: clampPort(newPort.value),
  });
  newName.value = '';
  newIp.value = '';
  newPort.value = 7777;
  touchServers();
}

function startEdit(idx: number) {
  const item = entries.value[idx];
  if (!item) return;
  editingIdx.value = idx;
  editName.value = item.name;
  editIp.value = item.ip;
  editPort.value = item.port;
}

function cancelEdit() {
  editingIdx.value = null;
}

function commitEdit(idx: number) {
  if (!store.servers) return;
  const ip = editIp.value.trim();
  if (!ip) return;
  const prev = store.servers.entries[idx];
  const nextName = editName.value.trim() || ip;
  const isMobileDed = store.servers.format === 'mobile-ded';
  store.servers.entries[idx] = {
    ...prev,
    name: nextName,
    customName: isMobileDed ? nextName : prev?.customName,
    ip,
    port: clampPort(editPort.value),
  };
  editingIdx.value = null;
  touchServers();
}

function moveServer(idx: number, delta: -1 | 1) {
  if (!store.servers) return;
  const target = idx + delta;
  if (target < 0 || target >= store.servers.entries.length) return;
  const [moved] = store.servers.entries.splice(idx, 1);
  store.servers.entries.splice(target, 0, moved);
  if (editingIdx.value === idx) editingIdx.value = target;
  touchServers();
}

function deleteServer(idx: number) {
  if (!store.servers) return;
  store.servers.entries.splice(idx, 1);
  if (editingIdx.value === idx) editingIdx.value = null;
  touchServers();
}

async function copyField(key: string, value: string, toastLabel: string) {
  const ok = await copyText(value, 'TerraFlora');
  if (ok) {
    copiedKey.value = key;
    showToast(t('common.gameConfig.extras.copiedToast', { label: toastLabel, value }));
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null;
    }, 1500);
  } else {
    showToast(t('common.gameConfig.copyFailed'));
  }
}

async function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const picked = input.files?.[0];
  input.value = '';
  if (!picked) return;
  try {
    const bytes = new Uint8Array(await picked.arrayBuffer());
    const parsed = parseServersDat(bytes);
    const fileName = picked.name || 'servers.dat';
    const keepExistingRelPath =
      props.source &&
      store.serversSource?.id === props.source.id &&
      store.serversRelPath &&
      store.serversFileName.toLowerCase() === fileName.toLowerCase();
    setServersState(parsed, {
      fileName,
      relPath: keepExistingRelPath ? store.serversRelPath : fileName,
      source: props.source,
    });
    if (props.source) touchServers();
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
</script>

<template>
  <Card class="bg-white border-[#EADFD9] shadow-sm">
    <input ref="fileInputRef" type="file" accept=".dat" class="hidden" @change="onImportFile" />

    <CardHeader class="p-3 pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
      <CardTitle class="text-xs font-bold text-[#4A3F3D] flex items-center gap-2">
        <span :style="getItemSpriteStyle(3099, 14)"></span>
        <span>{{ t('common.gameConfig.extras.serversTitle') }}</span>
        <span class="px-1.5 py-0.2 rounded-md text-[10px] font-semibold bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5]">
          {{ entries.length }}
        </span>
      </CardTitle>

      <Button
        variant="outline"
        size="xs"
        class="h-6 text-[11px] px-2 border-[#EADFD9] bg-white text-[#4A3F3D] hover:bg-[#EFE7E2] gap-1"
        @click="fileInputRef?.click()"
      >
        <Upload class="w-3 h-3" />
        <span>{{ t('common.gameConfig.extras.import') }}</span>
      </Button>
    </CardHeader>

    <CardContent class="p-3 pt-0 flex flex-col gap-3">
      <!-- 新增服务器 -->
      <div class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-wrap items-center gap-1.5">
        <Input
          v-model="newName"
          type="text"
          :placeholder="t('common.gameConfig.extras.serverNamePlaceholder')"
          class="h-8 text-xs bg-white border-[#EADFD9] text-[#4A3F3D] w-32 sm:w-40"
        />
        <Input
          v-model="newIp"
          type="text"
          :placeholder="t('common.gameConfig.extras.serverIpPlaceholder')"
          class="h-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D] flex-1 min-w-[140px]"
          @keyup.enter="addServer"
        />
        <Input
          v-model.number="newPort"
          type="number"
          min="1"
          max="65535"
          class="h-8 text-xs font-mono bg-white border-[#EADFD9] text-[#4A3F3D] w-20"
          @keyup.enter="addServer"
        />
        <Button
          variant="outline"
          size="sm"
          class="h-8 text-xs border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dfeBF5] font-semibold gap-1"
          @click="addServer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>{{ t('common.gameConfig.addSeed') }}</span>
        </Button>
      </div>

      <div
        v-if="entries.length === 0"
        class="p-6 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 text-center text-xs text-[#8E807C]"
      >
        {{ t('common.gameConfig.extras.serversEmpty') }}
      </div>

      <div
        v-else
        class="p-2.5 rounded-xl bg-[#FFF7F2] border border-[#EADFD9]/80 flex flex-col gap-1.5"
      >
        <div
          v-for="(srv, idx) in entries"
          :key="idx"
          :class="[
            'p-2 rounded-lg border transition-colors',
            editingIdx === idx
              ? 'bg-[#EEF4F9]/60 border-[#C4D6E5]'
              : 'bg-white border-[#EADFD9]'
          ]"
        >
          <!-- 行内编辑态 -->
          <div v-if="editingIdx === idx" class="flex flex-wrap items-center gap-1.5">
            <Input
              v-model="editName"
              type="text"
              :placeholder="t('common.gameConfig.extras.serverNamePlaceholder')"
              class="h-7 text-xs bg-white border-[#C4D6E5] text-[#4A3F3D] w-32 sm:w-40"
              @keyup.enter="commitEdit(idx)"
            />
            <Input
              v-model="editIp"
              type="text"
              :placeholder="t('common.gameConfig.extras.serverIpPlaceholder')"
              class="h-7 text-xs font-mono bg-white border-[#C4D6E5] text-[#4A3F3D] flex-1 min-w-[130px]"
              @keyup.enter="commitEdit(idx)"
            />
            <Input
              v-model.number="editPort"
              type="number"
              min="1"
              max="65535"
              class="h-7 text-xs font-mono bg-white border-[#C4D6E5] text-[#4A3F3D] w-20"
              @keyup.enter="commitEdit(idx)"
            />
            <button
              type="button"
              class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#C4D6E5] bg-[#EEF4F9] text-[#2F658D] hover:bg-[#dfeBF5] cursor-pointer"
              :title="t('common.actions.confirm')"
              @click="commitEdit(idx)"
            >
              <Check class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#EADFD9] bg-white text-[#6E625F] hover:bg-[#EFE7E2] cursor-pointer"
              :title="t('common.actions.cancel')"
              @click="cancelEdit"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>

          <!-- 展示态 -->
          <div v-else class="flex items-center justify-between gap-2">
            <div class="min-w-0 flex-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span class="text-xs font-semibold text-[#4A3F3D] truncate">{{ srv.name }}</span>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-mono bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5]/80 hover:bg-[#dfeBF5] transition-colors cursor-pointer"
                :title="t('common.gameConfig.extras.copyIp')"
                @click="copyField(`ip:${idx}`, srv.ip, 'IP')"
              >
                <span>{{ srv.ip }}</span>
                <Check v-if="copiedKey === `ip:${idx}`" class="w-3 h-3 text-emerald-600 shrink-0" />
                <Copy v-else class="w-2.5 h-2.5 opacity-60 shrink-0" />
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-mono bg-[#FFF7F2] text-[#6E625F] border border-[#EADFD9] hover:border-[#C4D6E5] hover:text-[#2F658D] transition-colors cursor-pointer"
                :title="t('common.gameConfig.extras.copyPort')"
                @click="copyField(`port:${idx}`, String(srv.port), t('common.gameConfig.extras.portLabel'))"
              >
                <span>:{{ srv.port }}</span>
                <Check v-if="copiedKey === `port:${idx}`" class="w-3 h-3 text-emerald-600 shrink-0" />
                <Copy v-else class="w-2.5 h-2.5 opacity-60 shrink-0" />
              </button>
            </div>
            <div class="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#6E625F] hover:bg-[#EFE7E2] cursor-pointer"
                :title="t('common.gameConfig.extras.copyFullAddr')"
                @click="copyField(`full:${idx}`, `${srv.ip}:${srv.port}`, t('common.gameConfig.extras.addrLabel'))"
              >
                <Check v-if="copiedKey === `full:${idx}`" class="w-3.5 h-3.5 text-emerald-600" />
                <Copy v-else class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#6E625F] hover:bg-[#EFE7E2] cursor-pointer"
                :title="t('common.gameConfig.extras.editServer')"
                @click="startEdit(idx)"
              >
                <Pencil class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#6E625F] hover:bg-[#EFE7E2] disabled:opacity-30 cursor-pointer"
                :disabled="idx === 0"
                @click="moveServer(idx, -1)"
              >
                <ArrowUp class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#6E625F] hover:bg-[#EFE7E2] disabled:opacity-30 cursor-pointer"
                :disabled="idx >= entries.length - 1"
                @click="moveServer(idx, 1)"
              >
                <ArrowDown class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                class="w-6 h-6 inline-flex items-center justify-center rounded-md text-[#B84A5A] hover:bg-[#FDECEF] cursor-pointer"
                :title="t('common.actions.delete')"
                @click="deleteServer(idx)"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
</template>
