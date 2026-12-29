<script lang="ts">
interface ModalStackEntry {
  id: symbol;
  close: () => void;
  closable: () => boolean;
}

const modalStack: ModalStackEntry[] = [];

export function hasOpenModal(): boolean {
  return modalStack.length > 0;
}

export function closeTopModal(): boolean {
  if (modalStack.length === 0) return false;
  const top = modalStack[modalStack.length - 1];
  if (top.closable()) {
    top.close();
  }
  return true;
}
</script>

<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';
import { getTransitionDuration } from '@/utils/motion';

let modalTitleSeq = 0;
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    open: boolean;
    variant?: 'dialog' | 'sheet';
    title?: string;
    subtitle?: string;
    maxWidthClass?: string;
    bodyClass?: string;
    panelClass?: string;
    zIndexClass?: string;
    closeOnOverlay?: boolean;
    showClose?: boolean;
  }>(),
  {
    variant: 'dialog',
    maxWidthClass: 'max-w-lg',
    bodyClass: 'p-3 overflow-y-auto flex-1 overscroll-contain',
    zIndexClass: 'z-[70]',
    closeOnOverlay: true,
    showClose: true,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const modalId = Symbol('app-modal');
const titleId = `app-modal-title-${++modalTitleSeq}`;
const panelRef = ref<HTMLElement | null>(null);
let previouslyFocused: HTMLElement | null = null;

function getFocusableElements(): HTMLElement[] {
  if (!panelRef.value) return [];
  return Array.from(panelRef.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.getClientRects().length > 0 || el === document.activeElement
  );
}

function syncStack(isOpen: boolean) {
  if (typeof document === 'undefined') return;
  if (isOpen) {
    if (!modalStack.some((m) => m.id === modalId)) {
      previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      modalStack.push({
        id: modalId,
        close: () => emit('close'),
        closable: () => props.showClose,
      });
    }
    document.body.style.overflow = 'hidden';
    void nextTick(() => {
      const panel = panelRef.value;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const focusables = getFocusableElements();
        (focusables[0] ?? panel).focus({ preventScroll: true });
      }
    });
  } else {
    const idx = modalStack.findIndex((m) => m.id === modalId);
    if (idx !== -1) {
      modalStack.splice(idx, 1);
    }
    if (modalStack.length === 0) {
      document.body.style.overflow = '';
    }
    if (previouslyFocused && document.contains(previouslyFocused)) {
      const target = previouslyFocused;
      previouslyFocused = null;
      target.focus({ preventScroll: true });
    } else {
      previouslyFocused = null;
    }
  }
}

watch(
  () => props.open,
  (val) => syncStack(val),
  { immediate: true }
);

function handleOverlayClick() {
  if (props.closeOnOverlay) {
    emit('close');
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (!props.open || modalStack[modalStack.length - 1]?.id !== modalId) return;
  if (e.key === 'Escape' && props.showClose) {
    emit('close');
    return;
  }
  if (e.key === 'Tab' && panelRef.value) {
    const focusables = getFocusableElements();
    if (focusables.length === 0) {
      e.preventDefault();
      panelRef.value.focus({ preventScroll: true });
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !panelRef.value.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !panelRef.value.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
  syncStack(false);
});
</script>

<template>
  <Teleport to="body">
    <transition
      :name="variant === 'sheet' ? 'tf-sheet' : 'tf-modal'"
      :duration="getTransitionDuration(variant === 'sheet' ? 240 : 210, variant === 'sheet' ? 170 : 140)"
    >
      <div
        v-if="open"
        :class="
          cn(
            'fixed inset-0 flex justify-center bg-foreground/38 backdrop-blur-[2px] select-none pointer-events-auto',
            variant === 'sheet'
              ? 'items-end sm:items-center sm:p-4'
              : 'items-center p-3 sm:p-4',
            zIndexClass
          )
        "
        @click.self="handleOverlayClick"
      >
        <div
          ref="panelRef"
          tabindex="-1"
          :class="
            cn(
              'tf-modal-panel bg-card border border-border shadow-2xl w-full max-h-[86dvh] flex flex-col overflow-hidden text-foreground pointer-events-auto focus:outline-none',
              variant === 'sheet' ? 'rounded-t-2xl sm:rounded-2xl' : 'rounded-2xl',
              maxWidthClass,
              panelClass
            )
          "
          role="dialog"
          aria-modal="true"
          :aria-labelledby="title && !$slots.header ? titleId : undefined"
        >
          <div
            v-if="title || $slots.header || showClose"
            class="px-3.5 py-2.5 border-b border-border bg-background/80 flex items-center justify-between gap-2 shrink-0"
          >
            <slot name="header">
              <div class="flex items-center gap-2 min-w-0">
                <slot name="icon" />
                <div class="min-w-0">
                  <h3 v-if="title" :id="titleId" class="text-sm font-bold text-foreground truncate">{{ title }}</h3>
                  <p v-if="subtitle" class="text-[11px] text-muted-foreground truncate mt-0.5">{{ subtitle }}</p>
                </div>
              </div>
            </slot>

            <button
              v-if="showClose"
              type="button"
              class="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
              :aria-label="t('common.actions.close')"
              :title="t('common.actions.close')"
              @click="emit('close')"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div :class="bodyClass">
            <slot />
          </div>

          <div
            v-if="$slots.footer"
            class="px-3.5 py-2 border-t border-border bg-background/75 shrink-0"
          >
            <slot name="footer" />
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>
