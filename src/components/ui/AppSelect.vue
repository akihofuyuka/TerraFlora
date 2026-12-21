<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { Check, ChevronDown } from 'lucide-vue-next';

export interface AppSelectOption {
  value: string | number;
  label: string;
  hint?: string;
}

const props = defineProps<{
  modelValue: string | number;
  options: readonly AppSelectOption[];
  placeholder?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | number): void;
}>();

const open = ref(false);
const openUpward = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const selectedOption = computed(() =>
  props.options.find((opt) => opt.value === props.modelValue) ?? null
);

async function toggle() {
  if (props.disabled) return;
  if (open.value) {
    open.value = false;
    return;
  }
  open.value = true;
  await nextTick();
  if (rootRef.value) {
    const rect = rootRef.value.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    openUpward.value = spaceBelow < 220 && rect.top > spaceBelow;
  }
}

function selectOption(val: string | number) {
  open.value = false;
  if (val !== props.modelValue) {
    emit('update:modelValue', val);
  }
}

function onDocPointerDown(e: MouseEvent) {
  if (!open.value || !rootRef.value) return;
  if (!rootRef.value.contains(e.target as Node)) {
    open.value = false;
  }
}

function onKeyDown(e: KeyboardEvent) {
  if (open.value && e.key === 'Escape') {
    open.value = false;
  }
}

onMounted(() => {
  document.addEventListener('mousedown', onDocPointerDown);
  document.addEventListener('keydown', onKeyDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocPointerDown);
  document.removeEventListener('keydown', onKeyDown);
});
</script>

<template>
  <div ref="rootRef" class="relative w-full">
    <button
      type="button"
      :disabled="disabled"
      aria-haspopup="listbox"
      :aria-expanded="open"
      class="w-full h-8 px-2.5 rounded-lg border border-[#EADFD9] bg-white text-[#4A3F3D] hover:border-[#C4D6E5] text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed"
      :class="open ? 'border-[#739CBF] ring-1 ring-[#739CBF]/25' : ''"
      @click="toggle"
    >
      <span class="truncate text-left">
        {{ selectedOption ? selectedOption.label : (placeholder || String(modelValue)) }}
      </span>
      <ChevronDown
        class="w-3.5 h-3.5 text-[#8E807C] transition-transform duration-150 shrink-0"
        :class="open ? 'rotate-180 text-[#2F658D]' : ''"
      />
    </button>

    <div
      v-if="open"
      role="listbox"
      :class="[
        'absolute left-0 right-0 min-w-[140px] max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-[#EADFD9] bg-white shadow-lg py-1 z-50',
        openUpward ? 'bottom-full mb-1' : 'top-full mt-1',
      ]"
    >
      <button
        v-for="opt in options"
        :key="String(opt.value)"
        type="button"
        role="option"
        :aria-selected="opt.value === modelValue"
        :class="[
          'w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer',
          opt.value === modelValue
            ? 'bg-[#EEF4F9] text-[#2F658D] font-bold'
            : 'text-[#4A3F3D] hover:bg-[#FFF7F2] font-medium',
        ]"
        @click="selectOption(opt.value)"
      >
        <span class="truncate">{{ opt.label }}</span>
        <span class="flex items-center gap-1 shrink-0">
          <span v-if="opt.hint" class="text-[10px] font-mono opacity-60">{{ opt.hint }}</span>
          <Check v-if="opt.value === modelValue" class="w-3.5 h-3.5 text-[#2F658D]" />
        </span>
      </button>
    </div>
  </div>
</template>
