<script setup lang="ts">
import { computed, ref } from 'vue';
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

const normalizedHex = computed(() => parseHexColor(props.targetHex));

const candidates = computed<MatchCandidate[]>(() => {
  if (!normalizedHex.value) return [];
  return props.matcher.matchCandidates(normalizedHex.value, props.options);
});

const tagLabels: Record<MaterialTag, string> = {
  falling: '下落',
  solid_top: '平台',
  unsafe_wall: '不安全墙',
  special: '特殊',
};

async function copyText(text: string, label: string) {
  const ok = await copyClipboardText(text, 'TerraFlora');
  showToast(ok ? `已复制${label}：${text}` : '复制失败，请手动选中复制');
}

function formatCandidateCopy(c: MatchCandidate): string {
  return `${c.material.name} (物品ID ${c.material.itemId}-${c.paintName}-#${c.hex})`;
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
    showToast(`已取消 #${hex} 的固定映射`);
  } else {
    next[hex] = { materialKey: materialKey(c.material), paintId: c.paintId };
    emit('update:options', { ...props.options, colorOverrides: next });
    showToast(`已锁定 #${hex} → ${c.material.name}（${c.paintName}）`);
  }
}

function clearActiveOverride() {
  const hex = normalizedHex.value;
  if (!hex || !props.options.colorOverrides?.[hex]) return;
  const next: ColorOverrideMap = { ...props.options.colorOverrides };
  delete next[hex];
  emit('update:options', { ...props.options, colorOverrides: next });
  showToast(`已解除 #${hex} 的固定映射`);
}

function excludeCandidate(c: MatchCandidate) {
  const key = materialKey(c.material);
  const { next, added } = toggleKeyInList(props.options.excludedMaterialKeys, key);
  emit('update:options', {
    ...props.options,
    excludedMaterialKeys: next,
  });
  showToast(added ? `已屏蔽 ${c.material.name}` : `已取消屏蔽 ${c.material.name}`);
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
      ? `已将 ${c.material.name} 加入自选清单（共 ${next.length} 项）`
      : `已将 ${c.material.name} 移出自选清单`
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
                title="点击复制色号"
                @click="copyText(`#${normalizedHex}`, '色号')"
              >
                <span>#{{ normalizedHex }}</span>
                <Copy class="w-3 h-3 text-[#8E807C]" />
              </button>
              <span
                v-if="transparentHint"
                class="text-[10px] px-1.5 py-0.5 rounded bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3] font-medium"
              >
                透明格（按画布底色计算）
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
            title="为该色号手动指定任意物品 + 固定油漆"
            @click="customOverrideOpen = true"
          >
            <SlidersHorizontal class="w-3 h-3" />
            <span>自定物品+漆</span>
          </button>
          <span class="text-[11px] text-[#8E807C]">
            Top {{ candidates.length }}
          </span>
        </div>
      </div>

      <div
        v-if="activeOverrideCandidate"
        class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#EEF4F9] border border-[#C4D6E5] text-[11px] text-[#2F658D]"
      >
        <span class="font-semibold truncate">
          已锁定：{{ activeOverrideCandidate.material.name }} · {{ activeOverrideCandidate.paintName }}（#{{ activeOverrideCandidate.hex }}）
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-[#C4D6E5] text-[#4A3F3D] hover:bg-[#FDECEF] hover:text-[#B84A5A] cursor-pointer shrink-0 font-semibold"
          @click="clearActiveOverride"
        >
          <PinOff class="w-3 h-3" />
          <span>解除锁定</span>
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
      请输入有效的 6 位十六进制色号（例如 <code class="px-1 py-0.5 bg-white rounded border border-[#EADFD9] font-mono">#4A90E2</code>）
    </div>

    <div
      v-else-if="candidates.length === 0"
      class="bg-[#FFF7F2] border border-[#EADFD9] rounded-xl py-10 px-4 text-center text-xs text-[#8E807C] flex flex-col items-center gap-2"
    >
      <span>
        {{
          (options.filterMode ?? 'exclude') === 'include' && includedSet.size === 0
            ? '自选清单为空，请点击「管理清单」添加材料，或切回「全库」。'
            : '当前筛选条件下无匹配结果，可尝试放开筛选条件或切换材料池。'
        }}
      </span>
      <button
        v-if="(options.filterMode ?? 'exclude') === 'include'"
        type="button"
        class="text-[11px] px-2.5 py-1 rounded-lg bg-white border border-[#EADFD9] text-[#4A3F3D] font-semibold hover:bg-[#F9D6DB]/40 cursor-pointer"
        @click="emit('update:options', { ...options, filterMode: 'exclude' })"
      >
        切回全库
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
        title="点击复制推荐材料信息"
        @click="copyText(formatCandidateCopy(c), '材料信息')"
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
            :title="c.paintName"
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
              {{ c.material.kind === 'tile' ? '方块' : '墙壁' }}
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
              已锁定
            </span>
            <span
              v-else-if="idx === 0"
              class="text-[10px] px-1.5 py-0 rounded font-semibold shrink-0 bg-[#F9D6DB] text-[#4A3F3D] border border-[#E598A3]"
            >
              最佳
            </span>
          </div>

          <div class="text-[11px] font-mono text-[#5E504D] mt-0.5 flex items-center gap-x-2 flex-wrap">
            <span>物品ID {{ c.material.itemId }}-{{ c.paintName }}-#{{ c.hex }}</span>
            <span class="text-[10px] text-[#8E807C]">
              {{ c.material.kind === 'tile' ? '方块' : '墙壁' }}ID {{ c.material.id }}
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
              点击复制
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
            :title="isLockedCandidate(c) ? '已锁定为该色号固定映射（点击取消）' : '锁定当前色号为此物品 + 固定漆'"
            @click.stop="togglePinCandidate(c)"
          >
            <Pin :class="['w-3.5 h-3.5', isLockedCandidate(c) ? 'fill-current' : '']" />
          </button>

          <button
            v-if="(options.filterMode ?? 'exclude') === 'include'"
            type="button"
            class="p-1.5 rounded-lg text-[#8E807C] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            title="从自选清单移出"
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
              :title="includedSet.has(materialKey(c.material)) ? '已在自选清单（点击取消）' : '加入自选清单'"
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
              title="屏蔽此材料（下次匹配跳过）"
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
