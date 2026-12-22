<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Copy, RotateCcw } from 'lucide-vue-next';
import {
  buildFilledCommand,
  getMissingRequiredParams,
  type ParsedCommandSyntax,
} from '@/core/tshockSyntax';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const props = defineProps<{
  parsed: ParsedCommandSyntax;
}>();

const emit = defineEmits<{
  (e: 'copy', cmd: string): void;
}>();

const { t, locale } = useI18n();
const listSep = computed(() => (locale.value.toLowerCase().startsWith('zh') ? '、' : ', '));
const values = ref<Record<number, string>>({});
const justCopied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const assembled = computed(() => buildFilledCommand(props.parsed, values.value));
const missingRequired = computed(() => getMissingRequiredParams(props.parsed, values.value));
const canCopy = computed(() => missingRequired.value.length === 0);
const hasAnyValue = computed(() => Object.values(values.value).some((v) => v.trim().length > 0));

onUnmounted(() => {
  if (copyTimer) {
    clearTimeout(copyTimer);
    copyTimer = null;
  }
});

function setVal(idx: number, val: string) {
  values.value = { ...values.value, [idx]: val };
}

function toggleOption(idx: number, val: string) {
  const cur = values.value[idx] ?? '';
  setVal(idx, cur === val ? '' : val);
}

function resetAll() {
  values.value = {};
}

function handleCopy() {
  if (!canCopy.value) return;
  emit('copy', assembled.value);
  justCopied.value = true;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    justCopied.value = false;
  }, 1200);
}
</script>

<template>
  <div
    class="mt-2 rounded-lg border border-border bg-background/85 p-2.5 flex flex-col gap-2.5"
    @click.stop
  >
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div
        v-for="(param, idx) in parsed.params"
        :key="`${idx}:${param.raw}`"
        class="flex flex-col gap-1"
      >
        <div class="flex items-center justify-between gap-1.5 text-[11px]">
          <span class="font-semibold text-foreground truncate">
            {{ param.labelZh }}
            <span v-if="param.required" class="text-primary ml-0.5">*</span>
            <span v-else class="text-muted-foreground font-normal ml-1">{{ t('common.lookup.optional') }}</span>
          </span>
          <code class="text-[10px] font-mono text-muted-foreground shrink-0">{{ param.raw }}</code>
        </div>

        <!-- 布尔标志参数（如 [-f] / [-d] / [-i]） -->
        <div v-if="param.kind === 'flag'" class="flex items-center gap-2">
          <button
            type="button"
            :class="[
              'h-7 px-2.5 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer',
              values[idx] === param.name
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-card text-foreground-soft border-border hover:bg-muted'
            ]"
            @click="toggleOption(idx, param.name)"
          >
            {{ param.name }}
          </button>
          <span class="text-[10px] text-muted-foreground truncate">{{ param.hintZh }}</span>
        </div>

        <!-- 固定枚举选择参数 -->
        <div v-else-if="param.kind === 'choice' && param.options" class="flex flex-wrap gap-1">
          <button
            v-for="opt in param.options"
            :key="opt.value"
            type="button"
            :class="[
              'px-2 py-0.5 rounded-md text-[11px] border transition-colors cursor-pointer',
              values[idx] === opt.value
                ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                : 'bg-card text-foreground-soft border-border hover:bg-muted'
            ]"
            @click="toggleOption(idx, opt.value)"
          >
            <span v-if="opt.labelZh">{{ opt.labelZh }}</span>
            <code class="font-mono text-[10px]" :class="opt.labelZh ? 'ml-1 opacity-75' : ''">{{ opt.value }}</code>
          </button>
        </div>

        <!-- 混合输入（支持自由输入 + 快捷选项胶囊） -->
        <div v-else-if="param.kind === 'hybrid'" class="flex flex-col gap-1">
          <Input
            :model-value="values[idx] ?? ''"
            type="text"
            :placeholder="param.hintZh"
            class="h-7 text-xs bg-card border-border text-foreground"
            @update:model-value="setVal(idx, String($event ?? ''))"
            @keydown.enter.prevent="handleCopy"
          />
          <div v-if="param.options?.length" class="flex flex-wrap gap-1">
            <button
              v-for="opt in param.options"
              :key="opt.value"
              type="button"
              :class="[
                'px-1.5 py-0 rounded text-[10px] border transition-colors cursor-pointer',
                values[idx] === opt.value
                  ? 'bg-info-soft text-info-foreground border-info-border font-bold'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground'
              ]"
              @click="toggleOption(idx, opt.value)"
            >
              {{ opt.labelZh ? `${opt.labelZh} (${opt.value})` : opt.value }}
            </button>
          </div>
        </div>

        <!-- 常规文本/数字参数 -->
        <Input
          v-else
          :model-value="values[idx] ?? ''"
          type="text"
          :placeholder="param.hintZh"
          class="h-7 text-xs bg-card border-border text-foreground"
          @update:model-value="setVal(idx, String($event ?? ''))"
          @keydown.enter.prevent="handleCopy"
        />
      </div>
    </div>

    <!-- 实时预览与一键复制 -->
    <div class="pt-2 border-t border-border/70 flex items-center justify-between gap-2 flex-wrap">
      <div class="flex flex-col gap-0.5 flex-1 min-w-0">
        <code class="text-xs font-mono text-primary font-semibold break-all select-text">
          {{ assembled }}
        </code>
        <span v-if="!canCopy" class="text-[10px] text-muted-foreground">
          {{ t('common.lookup.missingRequired', { fields: missingRequired.map((p) => p.labelZh).join(listSep) }) }}
        </span>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <Button
          v-if="hasAnyValue"
          variant="ghost"
          size="sm"
          class="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
          @click="resetAll"
        >
          <RotateCcw class="w-3 h-3" />
          <span>{{ t('common.lookup.reset') }}</span>
        </Button>
        <Button
          variant="default"
          size="sm"
          :disabled="!canCopy"
          class="h-7 px-2.5 text-[11px] bg-primary hover:bg-primary-hover text-white gap-1 disabled:opacity-50"
          @click="handleCopy"
        >
          <Check v-if="justCopied" class="w-3 h-3" />
          <Copy v-else class="w-3 h-3" />
          <span>{{ t('common.lookup.copyBuilt') }}</span>
        </Button>
      </div>
    </div>
  </div>
</template>
