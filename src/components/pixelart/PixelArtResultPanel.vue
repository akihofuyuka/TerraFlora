<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Ban, Copy, Pin, PinOff, Plus, SlidersHorizontal, Star, X } from 'lucide-vue-next';
import { showToast } from '@/store';
import { copyText as copyClipboardText } from '@/platform/clipboard';
import { getItemSpriteStyle } from '@/utils/sprite';
import {
  PixelArtMatcher,
  materialKey,
  normalizeColorOverrides,
  normalizeKeyList,
  parseHexColor,
  toggleKeyInList,
  type ColorOverrideMap,
  type MatchCandidate,
  type MatchOptions,
  type MaterialTag,
  type TagCounts,
} from '@/core/pixelArt';
import PixelArtFilterBar from './PixelArtFilterBar.vue';
import PixelArtColorOverridesModal from './PixelArtColorOverridesModal.vue';

const props = withDefaults(
  defineProps<{
    matcher: PixelArtMatcher;
    targetHex: string;
    options: MatchOptions;
    tagCounts?: TagCounts;
    detail?: string;
    transparentHint?: boolean;
    maxListHeightClass?: string;
    collapsibleFilter?: boolean;
  }>(),
  {
    detail: '',
    transparentHint: false,
    maxListHeightClass: 'max-h-[420px]',
    collapsibleFilter: false,
  }
);

const emit = defineEmits<{
  (e: 'update:options', value: MatchOptions): void;
}>();

const { t } = useI18n();

const normalizedHex = computed(() => parseHexColor(props.targetHex));

const candidates = computed<MatchCandidate[]>(() => {
  if (!normalizedHex.value) return [];
  return props.matcher.matchCandidates(normalizedHex.value, props.options);
});

const tagLabels = computed<Record<MaterialTag, string>>(() => ({
  falling: t('pixelart.common.tags.falling'),
  solid_top: t('pixelart.common.tags.solid_top'),
  unsafe_wall: t('pixelart.common.tags.unsafe_wall'),
  special: t('pixelart.common.tags.special'),
}));

function displayPaintName(paintId: number, rawName: string): string {
  return paintId === 0 ? t('pixelart.common.noPaint') : rawName;
}

async function copyText(text: string, label: string) {
  const ok = await copyClipboardText(text, 'TerraFlora');
  showToast(
    ok
      ? t('pixelart.result.copiedToast', { label, text })
      : t('pixelart.common.copyFailedManual')
  );
}

function formatCandidateCopy(c: MatchCandidate): string {
  const paint = displayPaintName(c.paintId, c.paintName);
  return `${c.material.name} (${t('pixelart.common.itemId', { id: c.material.itemId })}-${paint}-#${c.hex})`;
}

const customOverrideOpen = ref(false);

const includedSet = computed(() => new Set(normalizeKeyList(props.options.includedMaterialKeys)));

const activeOverride = computed(() =>
  normalizedHex.value ? props.options.colorOverrides?.[normalizedHex.value] ?? null : null
);

const activeOverrideCandidate = computed<MatchCandidate | null>(() => {
  if (!normalizedHex.value || !activeOverride.value) return null;
  return props.matcher.repository.resolveOverrideCandidate(
    normalizedHex.value,
    activeOverride.value,
    props.options.algorithm
  );
});

function isLockedCandidate(c: MatchCandidate): boolean {
  return Boolean(
    activeOverride.value &&
      activeOverride.value.materialKey === materialKey(c.material) &&
      activeOverride.value.paintId === c.paintId
  );
}

function togglePinCandidate(c: MatchCandidate) {
  const hex = normalizedHex.value;
  if (!hex) return;
  const next: ColorOverrideMap = normalizeColorOverrides(props.options.colorOverrides);
  if (isLockedCandidate(c)) {
    delete next[hex];
    emit('update:options', { ...props.options, colorOverrides: next });
    showToast(t('pixelart.result.toasts.unpinned', { hex }));
  } else {
    next[hex] = { materialKey: materialKey(c.material), paintId: c.paintId };
    emit('update:options', { ...props.options, colorOverrides: next });
    showToast(
      t('pixelart.result.toasts.pinned', {
        hex,
        name: c.material.name,
        paint: displayPaintName(c.paintId, c.paintName),
      })
    );
  }
}

function clearActiveOverride() {
  const hex = normalizedHex.value;
  if (!hex || !props.options.colorOverrides?.[hex]) return;
  const next: ColorOverrideMap = { ...props.options.colorOverrides };
  delete next[hex];
  emit('update:options', { ...props.options, colorOverrides: next });
  showToast(t('pixelart.result.toasts.clearedOverride', { hex }));
}

function excludeCandidate(c: MatchCandidate) {
  const key = materialKey(c.material);
  const { next, added } = toggleKeyInList(props.options.excludedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    excludedMaterialKeys: next,
  });
  showToast(
    added
      ? t('pixelart.result.toasts.excluded', { name: c.material.name })
      : t('pixelart.result.toasts.unexcluded', { name: c.material.name })
  );
}

function toggleIncludeCandidate(c: MatchCandidate) {
  const key = materialKey(c.material);
  const { next, added } = toggleKeyInList(props.options.includedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    includedMaterialKeys: next,
  });
  showToast(
    added
      ? t('pixelart.result.toasts.addedToCustom', { name: c.material.name, count: next.length })
      : t('pixelart.result.toasts.removedFromCustom', { name: c.material.name })
  );
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <!-- 目标色号摘要 -->
    <div
      v-if="normalizedHex"
      class="flex flex-col gap-2 bg-[#FFF7F2] border border-[#EADFD9] rounded-xl px-3 py-2.5"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="w-9 h-9 rounded-lg border-2 border-white shadow-xs shrink-0 ring-1 ring-[#EADFD9]"
            :style="{ backgroundColor: `#${normalizedHex}` }"
          ></div>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                class="font-mono text-sm font-bold text-[#4A3F3D] hover:text-[#739CBF] inline-flex items-center gap-1 cursor-pointer"
                :title="t('pixelart.result.copyHexTitle')"
                @click="copyText(`#${normalizedHex}`, t('pixelart.result.copyHexLabel'))"
              >
                <span>#{{ normalizedHex }}</span>
                <Copy class="w-3 h-3 text-[#8E807C]" />
              </button>
              <span
                v-if="transparentHint"
                class="text-[10px] px-1.5 py-0.5 rounded bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3] font-medium"
              >
                {{ t('pixelart.result.transparentBadge') }}
              </span>
            </div>
            <p v-if="detail" class="text-[11px] text-[#8E807C] mt-0.5 truncate">
              {{ detail }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            class="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-lg bg-white border border-[#C4D6E5] text-[#2F658D] font-semibold hover:bg-[#EEF4F9] cursor-pointer transition-colors"
            :title="t('pixelart.result.customOverrideTitle')"
            @click="customOverrideOpen = true"
          >
            <SlidersHorizontal class="w-3 h-3" />
            <span>{{ t('pixelart.result.customOverrideButton') }}</span>
          </button>
          <span class="text-[11px] text-[#8E807C]">
            {{ t('pixelart.result.topCount', { count: candidates.length }) }}
          </span>
        </div>
      </div>

      <div
        v-if="activeOverrideCandidate"
        class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] text-[11px] text-[#2F658D]"
      >
        <span class="font-semibold truncate">
          {{
            t('pixelart.result.lockedSummary', {
              name: activeOverrideCandidate.material.name,
              paint: displayPaintName(activeOverrideCandidate.paintId, activeOverrideCandidate.paintName),
              hex: activeOverrideCandidate.hex,
            })
          }}
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-[#C4D6E5] text-[#4A3F3D] hover:bg-[#FDECEF] hover:text-[#B84A5A] cursor-pointer shrink-0 font-semibold"
          @click="clearActiveOverride"
        >
          <PinOff class="w-3 h-3" />
          <span>{{ t('pixelart.result.unlockButton') }}</span>
        </button>
      </div>
    </div>

    <!-- 筛选控件 -->
    <PixelArtFilterBar
      :options="options"
      :tag-counts="tagCounts ?? matcher.repository.tagCounts"
      :repository="matcher.repository"
      :initial-hex="normalizedHex ?? undefined"
      :collapsible="collapsibleFilter"
      @update:options="emit('update:options', $event)"
    />

    <!-- 匹配结果列表 -->
    <div
      v-if="!normalizedHex"
      class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl py-10 px-4 text-center text-xs text-[#8E807C]"
    >
      <i18n-t keypath="pixelart.result.invalidHexPrompt" tag="span">
        <template #example>
          <code class="px-1 py-0.5 bg-white rounded border border-[#EADFD9] font-mono">#4A90E2</code>
        </template>
      </i18n-t>
    </div>

    <div
      v-else-if="candidates.length === 0"
      class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl py-10 px-4 text-center text-xs text-[#8E807C] flex flex-col items-center gap-2"
    >
      <span>
        {{
          (options.filterMode ?? 'exclude') === 'include' && includedSet.size === 0
            ? t('pixelart.result.emptyCustomList')
            : t('pixelart.result.noMatches')
        }}
      </span>
      <button
        v-if="(options.filterMode ?? 'exclude') === 'include'"
        type="button"
        class="text-[11px] px-2.5 py-1 rounded-lg bg-white border border-[#EADFD9] text-[#4A3F3D] font-semibold hover:bg-[#F9D6DB]/40 cursor-pointer"
        @click="emit('update:options', { ...options, filterMode: 'exclude' })"
      >
        {{ t('pixelart.common.switchBackToAll') }}
      </button>
    </div>

    <div
      v-else
      :class="[
        'bg-white border border-[#EADFD9] rounded-xl divide-y divide-[#EADFD9]/70 overflow-y-auto shadow-2xs',
        maxListHeightClass
      ]"
    >
      <div
        v-for="(c, idx) in candidates"
        :key="`${c.material.kind}-${c.material.id}-${c.paintId}-${c.hex}`"
        class="px-3 py-2 flex items-center gap-2.5 hover:bg-[#FFF7F2] transition-colors cursor-pointer group"
        :title="t('pixelart.result.copyCandidateTitle')"
        @click="copyText(formatCandidateCopy(c), t('pixelart.result.copyMaterialLabel'))"
      >
        <!-- 目标对比色块 -->
        <div
          class="w-7 h-7 rounded-lg border border-[#EADFD9] shadow-2xs shrink-0"
          :style="{ backgroundColor: `#${c.hex}` }"
        ></div>

        <!-- 游戏内物品与油漆贴图 -->
        <div class="relative w-8 h-8 rounded-lg bg-[#EFE7E2] border border-[#EADFD9] flex items-center justify-center shrink-0">
          <span :style="getItemSpriteStyle(c.material.itemId, 24)"></span>
          <span
            v-if="c.paintItemId"
            class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white border border-[#EADFD9] flex items-center justify-center shadow-2xs"
            :title="displayPaintName(c.paintId, c.paintName)"
          >
            <span :style="getItemSpriteStyle(c.paintItemId, 12)"></span>
          </span>
        </div>

        <!-- 名称与 ID 信息 -->
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-xs sm:text-sm font-bold text-[#4A3F3D] truncate">
              {{ c.material.name }}
            </span>
            <span
              :class="[
                'text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 border',
                c.material.kind === 'tile'
                  ? 'bg-[#EEF4F9] text-[#2F658D] border-[#C4D6E5]'
                  : 'bg-[#F9D6DB]/60 text-[#4A3F3D] border-[#E598A3]/50'
              ]"
            >
              {{ c.material.kind === 'tile' ? t('pixelart.common.blockBadge') : t('pixelart.common.wallBadge') }}
            </span>
            <span
              v-for="tag in c.material.tags"
              :key="tag"
              class="text-[10px] px-1 py-0 rounded bg-[#EFE7E2] text-[#5E504D] font-medium shrink-0"
            >
              {{ tagLabels[tag] }}
            </span>
            <span
              v-if="isLockedCandidate(c)"
              class="text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 bg-[#EEF4F9] text-[#2F658D] border border-[#C4D6E5]"
            >
              {{ t('pixelart.result.lockedBadge') }}
            </span>
            <span
              v-else-if="idx === 0"
              class="text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3]"
            >
              {{ t('pixelart.result.bestBadge') }}
            </span>
          </div>

          <div class="text-[11px] font-mono text-[#5E504D] mt-0.5 flex items-center gap-x-2 flex-wrap">
            <span>{{ t('pixelart.common.itemId', { id: c.material.itemId }) }}-{{ displayPaintName(c.paintId, c.paintName) }}-#{{ c.hex }}</span>
            <span class="text-[10px] text-[#8E807C]">
              {{ c.material.kind === 'tile' ? t('pixelart.common.tileId', { id: c.material.id }) : t('pixelart.common.wallId', { id: c.material.id }) }}
            </span>
          </div>
        </div>

        <!-- 相似度 + 锁定色号 / 加入自选 / 屏蔽按钮 -->
        <div class="flex items-center gap-1 shrink-0 pl-1">
          <div class="text-right mr-0.5">
            <div
              :class="[
                'text-xs sm:text-sm font-bold font-mono tabular-nums',
                c.similarity >= 0.95 ? 'text-[#739CBF]' : 'text-[#4A3F3D]'
              ]"
            >
              {{ (c.similarity * 100).toFixed(2) }}%
            </div>
            <div class="text-[10px] text-[#8E807C] opacity-0 group-hover:opacity-100 transition-opacity">
              {{ t('pixelart.result.clickToCopy') }}
            </div>
          </div>

          <button
            type="button"
            :class="[
              'p-1.5 rounded-lg transition-colors cursor-pointer',
              isLockedCandidate(c)
                ? 'bg-[#EEF4F9] text-[#2F658D] hover:bg-rose-50 hover:text-rose-600'
                : 'text-[#8E807C] hover:text-[#2F658D] hover:bg-[#EEF4F9]'
            ]"
            :title="isLockedCandidate(c) ? t('pixelart.result.unpinTitle') : t('pixelart.result.pinTitle')"
            @click.stop="togglePinCandidate(c)"
          >
            <Pin :class="['w-3.5 h-3.5', isLockedCandidate(c) ? 'fill-current' : '']" />
          </button>

          <button
            v-if="(options.filterMode ?? 'exclude') === 'include'"
            type="button"
            class="p-1.5 rounded-lg text-[#8E807C] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            :title="t('pixelart.result.removeFromCustomTitle')"
            @click.stop="toggleIncludeCandidate(c)"
          >
            <X class="w-3.5 h-3.5" />
          </button>

          <template v-else>
            <button
              type="button"
              :class="[
                'p-1.5 rounded-lg transition-colors cursor-pointer',
                includedSet.has(materialKey(c.material))
                  ? 'bg-[#739CBF]/15 text-[#739CBF] hover:bg-rose-50 hover:text-rose-600'
                  : 'text-[#8E807C] hover:text-[#2F658D] hover:bg-[#739CBF]/10'
              ]"
              :title="includedSet.has(materialKey(c.material)) ? t('pixelart.result.inCustomTitle') : t('pixelart.result.addToCustomTitle')"
              @click.stop="toggleIncludeCandidate(c)"
            >
              <Star
                v-if="includedSet.has(materialKey(c.material))"
                class="w-3.5 h-3.5 fill-current"
              />
              <Plus v-else class="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              class="p-1.5 rounded-lg text-[#8E807C] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              :title="t('pixelart.result.excludeTitle')"
              @click.stop="excludeCandidate(c)"
            >
              <Ban class="w-3.5 h-3.5" />
            </button>
          </template>
        </div>
      </div>
    </div>

    <PixelArtColorOverridesModal
      :open="customOverrideOpen"
      :repository="matcher.repository"
      :options="options"
      :initial-hex="normalizedHex ?? undefined"
      @close="customOverrideOpen = false"
      @update:options="emit('update:options', $event)"
    />
  </div>
</template>
