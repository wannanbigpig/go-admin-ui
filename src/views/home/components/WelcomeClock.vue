<template>
    <time class="welcome-clock" :datetime="now.toISOString()">
        <button class="welcome-clock__toggle" type="button" :title="toggleLabel" :aria-label="`${timeLabel} · ${toggleLabel}`" @click="toggleClock">
            <span v-if="mode === 'analog'" class="welcome-clock__face" :style="handAngles" aria-hidden="true">
                <span v-for="tick in 12" :key="tick" class="welcome-clock__tick" :style="{ transform: `rotate(${tick * 30}deg)` }" />
                <span class="welcome-clock__hand welcome-clock__hand--hour" />
                <span class="welcome-clock__hand welcome-clock__hand--minute" />
                <span class="welcome-clock__hand welcome-clock__hand--second" />
            </span>
            <span v-else class="welcome-clock__time">{{ timeLabel }}</span>
        </button>
        <span class="welcome-clock__date">{{ dateLabel }} {{ weekdayLabel }}</span>
        <span v-if="lunarDate" class="welcome-clock__lunar">
            <span class="welcome-clock__lunar-date">{{ lunarDate }}</span>
            <span v-if="solarTerm" class="welcome-clock__solar-term" lang="zh-CN">{{ solarTerm }}</span>
        </span>
        <span v-if="ganZhiDate" class="welcome-clock__ganzhi" lang="zh-CN">{{ ganZhiDate }}</span>
    </time>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { WelcomeClockMode } from '@/stores/setting'
import { Logger } from '@/utils/logger'

const props = defineProps<{ locale: string }>()
const mode = defineModel<WelcomeClockMode>({ required: true })
const { t } = useI18n()
const now = shallowRef(new Date())
const lunarCalendar = shallowRef<Pick<typeof import('lunar-typescript'), 'Solar' | 'LunarMonth'>>()
const civilHour = computed(() => {
    const current = now.value
    const hour = new Date(0)
    hour.setUTCFullYear(current.getFullYear(), current.getMonth(), current.getDate())
    hour.setUTCHours(current.getHours())
    return hour.getTime()
})
const dateFormatter = computed(() => new Intl.DateTimeFormat(props.locale, { year: 'numeric', month: 'long', day: 'numeric' }))
const weekdayFormatter = computed(() => new Intl.DateTimeFormat(props.locale, { weekday: 'long' }))
const timeFormatter = computed(() => new Intl.DateTimeFormat(props.locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }))
const dateLabel = computed(() => dateFormatter.value.format(now.value))
const weekdayLabel = computed(() => weekdayFormatter.value.format(now.value))
const timeLabel = computed(() => timeFormatter.value.format(now.value))
const toggleLabel = computed(() => t(mode.value === 'analog' ? 'home.dashboard.showDigitalClock' : 'home.dashboard.showAnalogClock'))
const handAngles = computed(() => {
    const current = now.value
    const seconds = current.getSeconds()
    const minutes = current.getMinutes() + seconds / 60
    const hours = (current.getHours() % 12) + minutes / 60
    return {
        '--clock-hour-angle': `${hours * 30}deg`,
        '--clock-minute-angle': `${minutes * 6}deg`,
        '--clock-second-angle': `${seconds * 6}deg`,
    }
})
const lunarDetails = computed(() => {
    const calendar = lunarCalendar.value
    if (!calendar) return

    const hour = new Date(civilHour.value)
    const solar = calendar.Solar.fromYmdHms(hour.getUTCFullYear(), hour.getUTCMonth() + 1, hour.getUTCDate(), hour.getUTCHours(), 0, 0)
    const lunar = solar.getLunar()
    const month = calendar.LunarMonth.fromYm(lunar.getYear(), lunar.getMonth())
    return { lunar, month }
})
const lunarDate = computed(() => {
    const lunar = lunarDetails.value?.lunar
    if (!lunar) return ''

    const month = lunar.getMonth()
    const monthName = Math.abs(month) === 11 ? '十一' : lunar.getMonthInChinese().replace(/^闰/, '')
    return t(month < 0 ? 'home.dashboard.lunarLeapDate' : 'home.dashboard.lunarDate', {
        month: props.locale === 'zh-CN' ? monthName : Math.abs(month),
        day: props.locale === 'zh-CN' ? lunar.getDayInChinese() : lunar.getDay(),
    })
})
const solarTerm = computed(() => lunarDetails.value?.lunar.getJieQi())
const ganZhiDate = computed(() => {
    const details = lunarDetails.value
    if (!details?.month) return ''

    const { lunar, month } = details
    return `${lunar.getYearInGanZhi()}${lunar.getYearShengXiao()}年 ${month.getGanZhi()}月 ${lunar.getDayInGanZhi()}日 ${lunar.getTimeInGanZhi()}时`
})

const secondMs = 1_000
let refreshTimer: number | undefined

function toggleClock() {
    mode.value = mode.value === 'analog' ? 'digital' : 'analog'
}

function refreshClock() {
    window.clearTimeout(refreshTimer)
    if (document.hidden) return

    const current = new Date()
    now.value = current
    refreshTimer = window.setTimeout(refreshClock, secondMs - (current.getTime() % secondMs))
}

onMounted(() => {
    document.addEventListener('visibilitychange', refreshClock)
    refreshClock()
    void import('lunar-typescript')
        .then(({ Solar, LunarMonth }) => {
            lunarCalendar.value = { Solar, LunarMonth }
        })
        .catch((error) => Logger.warn('加载首页农历失败', error))
})

onUnmounted(() => {
    document.removeEventListener('visibilitychange', refreshClock)
    window.clearTimeout(refreshTimer)
})
</script>

<style scoped lang="scss">
.welcome-clock {
    display: flex;
    flex: 0 0 clamp(170px, 26%, 350px);
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--xl-space-2);
    min-width: max-content;
    text-align: center;
}

.welcome-clock__date,
.welcome-clock__lunar,
.welcome-clock__ganzhi {
    color: var(--el-text-color-secondary);
    line-height: 1.4;
}

.welcome-clock__date {
    font-size: var(--xl-font-md);
    font-weight: 500;
}

.welcome-clock__lunar,
.welcome-clock__ganzhi {
    font-size: var(--xl-font-sm);
}

.welcome-clock__lunar {
    display: flex;
    justify-content: center;
    column-gap: clamp(6px, 1.6vw, 12px);
}

.welcome-clock__lunar-date,
.welcome-clock__solar-term,
.welcome-clock__ganzhi {
    white-space: nowrap;
}

.welcome-clock__toggle {
    display: grid;
    place-items: center;
    max-width: 100%;
    padding: 0;
    border: 0;
    border-radius: var(--el-border-radius-base);
    background: transparent;
    color: var(--el-text-color-primary);
    font: inherit;
    cursor: pointer;

    &:hover {
        color: var(--el-color-primary);
    }

    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 4px;
    }
}

.welcome-clock__time {
    font-size: clamp(2.25rem, 3.2vw, 3.25rem);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.05;
}

.welcome-clock__face {
    position: relative;
    display: block;
    width: clamp(80px, 7vw, 96px);
    aspect-ratio: 1;
    border: 1px solid var(--el-border-color);
    border-radius: 50%;
    background: var(--el-bg-color);

    &::after {
        position: absolute;
        z-index: 1;
        inset: 50% auto auto 50%;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        transform: translate(-50%, -50%);
        content: '';
    }
}

.welcome-clock__toggle:hover .welcome-clock__face {
    border-color: var(--el-color-primary);
}

.welcome-clock__tick {
    position: absolute;
    inset: 0;

    &::before {
        position: absolute;
        top: 8%;
        left: 50%;
        width: 2px;
        height: 4%;
        border-radius: 1px;
        background: var(--el-text-color-secondary);
        transform: translateX(-50%);
        content: '';
    }

    &:nth-child(3n)::before {
        height: 7%;
        background: currentColor;
    }
}

.welcome-clock__hand {
    position: absolute;
    bottom: 50%;
    left: 50%;
    width: 2px;
    border-radius: 2px;
    background: currentColor;
    transform: translateX(-50%) rotate(var(--clock-hand-angle));
    transform-origin: center bottom;
}

.welcome-clock__hand--hour {
    --clock-hand-angle: var(--clock-hour-angle);

    width: 3px;
    height: 24%;
}

.welcome-clock__hand--minute {
    --clock-hand-angle: var(--clock-minute-angle);

    height: 33%;
}

.welcome-clock__hand--second {
    --clock-hand-angle: var(--clock-second-angle);

    width: 1px;
    height: 39%;
    background: var(--el-color-primary);
}

@media (max-width: 768px) {
    .welcome-clock {
        flex: none;
        width: 100%;
        min-width: 0;
        padding-top: var(--xl-space-3);
        border-top: 1px solid var(--el-border-color-lighter);
    }
}
</style>
