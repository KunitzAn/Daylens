<script setup lang="ts">
import { MoreHorizontal } from '@lucide/vue'
import { computed } from 'vue'
import type { Category, Entry, Tag } from '../lib/db'
import { capitalizeFirst, formatDateWithWeekday, formatDayMonth, formatTime, shiftDate } from '../lib/date'
import { eventsOf } from '../lib/events'
import { resolveIcon } from '../lib/icons'
import { moodLevel } from '../lib/mood'
import { moodColor } from '../lib/moodColors'
import { isPrevDayTag } from '../lib/prevDay'
import { effectTagsOf, entryValue, formatScaleValue, influenceColor, influenceKey, influenceLabel, influencesOn } from '../lib/scales'
import EventRow from './EventRow.vue'
import InfluenceMark from './InfluenceMark.vue'
import MoodTile from './MoodTile.vue'

const props = defineProps<{
  entry: Entry
  tagsById: Map<string, Tag>
  categoriesById: Map<string, Category>
  /** Вчерашняя запись — для связей «на следующий день» (таблетка на ночь → сон). */
  prevEntry?: Entry
}>()

const emit = defineEmits<{ open: []; menu: [] }>()

const mood = computed(() => (props.entry.mood === null ? null : moodLevel(props.entry.mood)))

const entryTags = computed(() =>
  props.entry.tagIds
    .map((id) => props.tagsById.get(id))
    .filter((tag): tag is Tag => tag !== undefined),
)

// Шкалы со значением — отдельной строкой. Ноль у 0–10 не показываем: «тревоги
// не было» — не новость для ленты. Отметка-шкала без значения (запись до
// того, как она стала шкалой) остаётся обычной галочкой, как и была.
const effectTags = computed(() => effectTagsOf([...props.tagsById.values()]))

const scaleRows = computed(() =>
  entryTags.value
    .filter((tag) => tag.scale && entryValue(props.entry, tag.id) !== null)
    .map((tag) => ({
      tag,
      value: entryValue(props.entry, tag.id)!,
      // Что повлияло на эту шкалу в этот день — значками рядом с числом.
      influences: influencesOn(tag.id, effectTags.value, props.entry, props.prevEntry),
    }))
    .filter(({ tag, value }) => tag.scale!.kind !== 'rating' || value >= 1),
)
const plainTags = computed(() =>
  entryTags.value.filter((tag) => !tag.scale || entryValue(props.entry, tag.id) === null),
)

const events = computed(() => eventsOf(props.entry))

function tagColor(tag: Tag): string {
  return props.categoriesById.get(tag.categoryId)?.color ?? 'var(--fg-faint)'
}
</script>

<template>
  <article
    role="button"
    tabindex="0"
    @click="emit('open')"
    @keyup.enter="emit('open')"
    class="card press relative p-4 flex flex-col gap-3 text-left w-full cursor-pointer overflow-hidden"
  >
    <!-- Цвет дня — тонкой полосой по левому краю, а не заливкой всей
         карточки: заметка — главный текст ленты и должна остаться на чистом. -->
    <span
      v-if="entry.mood !== null"
      aria-hidden="true"
      class="absolute left-0 top-4 bottom-4 w-[3px] rounded-r-full"
      :style="{ backgroundColor: moodColor(entry.mood) }"
    />

    <header class="flex items-center gap-3">
      <MoodTile v-if="entry.mood !== null" :level="entry.mood" :size="44" />
      <div class="min-w-0 flex-1">
        <!-- Без настроения (утром только сон) — подпись честно говорит это,
             а не пустую строку. -->
        <p class="text-[15px] font-semibold" :class="mood ? 'text-fg' : 'text-fg-subtle'">
          {{ mood?.label ?? 'Настроение не отмечено' }}
        </p>
        <p class="text-xs text-fg-subtle truncate">
          {{ capitalizeFirst(formatDateWithWeekday(entry.date)) }} · {{ formatTime(entry.createdAt) }}
        </p>
      </div>
      <button
        type="button"
        :aria-label="`Действия с записью за ${formatDateWithWeekday(entry.date)}`"
        @click.stop="emit('menu')"
        class="-mr-1 w-8 h-8 rounded-full flex items-center justify-center text-fg-faint hover:text-fg-muted hover:bg-muted shrink-0"
      >
        <MoreHorizontal :size="18" />
      </button>
    </header>

    <div v-if="events.length" class="flex flex-col gap-2">
      <EventRow v-for="event in events" :key="event.id" :event="event" :tags-by-id="tagsById" />
    </div>

    <div v-if="scaleRows.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="row in scaleRows"
        :key="row.tag.id"
        class="inline-flex items-center gap-1.5 rounded-full border border-line pl-2 pr-2.5 py-1 text-xs font-medium text-fg-muted"
      >
        <component :is="resolveIcon(row.tag.icon)" :size="13" :stroke-width="2.2" :style="{ color: tagColor(row.tag) }" />
        {{ row.tag.name }}
        <span class="font-bold tabular-nums text-fg">
          {{ formatScaleValue(row.tag.scale!, row.value) }}
        </span>
        <InfluenceMark
          v-for="inf in row.influences"
          :key="influenceKey(inf)"
          :direction="inf.direction"
          :color="influenceColor(inf, categoriesById)"
          :size="12"
          :label="`${influenceLabel(inf)}${inf.lag === 1 ? ', накануне' : ''}`"
        />
      </span>
    </div>

    <div v-if="plainTags.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="tag in plainTags"
        :key="tag.id"
        class="inline-flex items-center gap-1.5 rounded-full bg-muted pl-2 pr-2.5 py-1 text-xs font-medium text-fg-muted"
      >
        <component
          :is="resolveIcon(tag.icon)"
          :size="13"
          :stroke-width="2.2"
          :style="{ color: tagColor(tag) }"
        />
        {{ tag.name }}
        <span v-if="isPrevDayTag(tag)" class="font-normal text-fg-subtle">за {{ formatDayMonth(shiftDate(entry.date, -1)) }}</span>
      </span>
    </div>

    <p v-if="entry.note" class="selectable text-[15px] leading-relaxed text-fg whitespace-pre-line">{{ entry.note }}</p>
  </article>
</template>
