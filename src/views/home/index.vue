<template>
    <div class="dashboard-page">
        <el-row :gutter="16" class="dashboard-row">
            <el-col :span="24">
                <el-card shadow="never" class="welcome-card">
                    <div class="welcome-content">
                        <div>
                            <p class="eyebrow">{{ t('home.dashboard.today') }}</p>
                            <h1>{{ t('home.dashboard.greeting', { name: username }) }}</h1>
                            <p class="welcome-desc">{{ t('home.dashboard.summary') }}</p>
                            <div class="login-meta">
                                <el-tag type="info" effect="plain">{{ t('home.loginTime') }}: {{ loginTime }}</el-tag>
                                <el-tag type="info" effect="plain">{{ t('home.lastLoginIp') }}: {{ lastLoginIP }}</el-tag>
                            </div>
                            <el-alert v-if="personalFailed && !personalLoading" class="welcome-state" type="error" :title="t('home.dashboard.personalLoadFailed')" :closable="false" show-icon>
                                <template #default>
                                    <el-button link type="primary" :loading="personalLoading" @click="refreshDashboard">{{ t('home.dashboard.retry') }}</el-button>
                                </template>
                            </el-alert>
                        </div>
                        <WelcomeClock v-model="settingStore.welcomeClockMode" :locale="settingStore.locale" />
                    </div>
                </el-card>
            </el-col>
        </el-row>

        <div class="dashboard-layout">
            <section class="dashboard-panel shortcut-card" aria-labelledby="dashboard-shortcuts-title">
                <header class="dashboard-panel__header">
                    <h2 id="dashboard-shortcuts-title" class="section-title">{{ t('home.dashboard.shortcuts') }}</h2>
                </header>
                <div class="shortcut-grid">
                    <button v-for="item in shortcuts" :key="item.key" type="button" class="shortcut-btn" :title="item.label" :aria-label="item.label" @click="goShortcut(item.path)">
                        <span class="shortcut-icon" aria-hidden="true">
                            <i-ep-user v-if="item.key === 'users'" />
                            <i-ep-lock v-else-if="item.key === 'roles'" />
                            <i-ep-menu v-else-if="item.key === 'menus'" />
                            <i-ep-document v-else-if="item.key === 'logs'" />
                            <i-ep-setting v-else-if="item.key === 'config'" />
                            <i-ep-tickets v-else-if="item.key === 'tasks'" />
                            <i-ep-user-filled v-else-if="item.key === 'profile'" />
                        </span>
                        <span class="shortcut-label">{{ item.displayLabel }}</span>
                    </button>
                </div>
            </section>

            <div class="workspace-board">
                <section v-if="hasPermission('dashboard:overview') || hasPermission('dashboard:statistics')" class="dashboard-panel workspace-overview" aria-labelledby="dashboard-overview-title">
                    <header class="dashboard-panel__header">
                        <h2 id="dashboard-overview-title" class="section-title">{{ t('home.dashboard.globalTitle') }}</h2>
                        <div v-if="hasPermission('dashboard:statistics') && !statisticsFailed" class="chart-toolbar" role="group" aria-labelledby="dashboard-statistics-range-label">
                            <span id="dashboard-statistics-range-label" class="chart-toolbar__label">{{ t('home.dashboard.range.label') }}</span>
                            <el-button-group>
                                <el-button data-testid="dashboard-range-7d" size="small" :type="statisticsRangePreset === '7d' ? 'primary' : 'default'" @click="selectStatisticsRange('7d')">
                                    {{ t('home.dashboard.range.sevenDays') }}
                                </el-button>
                                <el-button data-testid="dashboard-range-30d" size="small" :type="statisticsRangePreset === '30d' ? 'primary' : 'default'" @click="selectStatisticsRange('30d')">
                                    {{ t('home.dashboard.range.thirtyDays') }}
                                </el-button>
                                <el-button data-testid="dashboard-range-custom" size="small" :type="statisticsRangePreset === 'custom' ? 'primary' : 'default'" @click="selectStatisticsRange('custom')">
                                    {{ t('home.dashboard.range.custom') }}
                                </el-button>
                            </el-button-group>
                            <el-date-picker
                                v-if="statisticsRangePreset === 'custom'"
                                v-model="customStatisticsRange"
                                data-testid="dashboard-custom-range"
                                class="chart-toolbar__date"
                                type="daterange"
                                size="small"
                                unlink-panels
                                value-format="YYYY-MM-DD"
                                :clearable="false"
                                :disabled-date="disableFutureStatisticsDate"
                                :start-placeholder="t('common.date.start')"
                                :end-placeholder="t('common.date.end')"
                                @change="handleCustomStatisticsRangeChange"
                            />
                            <el-button
                                data-testid="dashboard-statistics-refresh"
                                size="small"
                                circle
                                :loading="statisticsRefreshing"
                                :disabled="!statisticsQuery"
                                :title="t('home.dashboard.refresh')"
                                :aria-label="t('home.dashboard.refresh')"
                                @click="refreshStatistics"
                            >
                                <i-ep-refresh-right />
                            </el-button>
                        </div>
                    </header>

                    <div v-if="hasPermission('dashboard:overview')" class="overview-metrics">
                        <el-alert v-if="overviewFailed" type="error" :title="t('home.dashboard.overviewLoadFailed')" :closable="false" show-icon>
                            <template #default>
                                <el-button link type="primary" :loading="dashboardLoading" @click="refreshDashboard">{{ t('home.dashboard.retry') }}</el-button>
                            </template>
                        </el-alert>
                        <div v-else-if="dashboardLoading && !dashboardOverview" class="metric-strip">
                            <el-skeleton v-for="item in metricSkeletons" :key="item" class="overview-metric" :rows="2" animated />
                        </div>
                        <div v-else-if="metricCards.length" class="metric-strip">
                            <div v-for="item in metricCards" :key="item.key" class="overview-metric" :class="{ 'overview-metric--requests': item.key === DashboardMetricKind.requests }">
                                <el-statistic :title="item.title" :value="item.value" :suffix="item.suffix">
                                    <template #title>
                                        <span class="metric-label">
                                            <span class="metric-icon" :class="item.tone" aria-hidden="true">
                                                <i-ep-user v-if="item.key === DashboardMetricKind.users" />
                                                <i-ep-data-line v-else-if="item.key === DashboardMetricKind.requests" />
                                                <i-ep-warning v-else-if="item.key === DashboardMetricKind.errors" />
                                                <i-ep-circle-check v-else-if="item.key === DashboardMetricKind.tasks" />
                                            </span>
                                            {{ item.title }}
                                        </span>
                                    </template>
                                </el-statistic>
                                <div class="metric-footer">
                                    <span>{{ item.compare }}</span>
                                    <span class="metric-change" :class="'is-' + item.tagType">{{ item.change }}</span>
                                </div>
                            </div>
                        </div>
                        <div v-else class="dashboard-empty">{{ t('home.dashboard.noMetrics') }}</div>
                    </div>

                    <div v-if="hasPermission('dashboard:statistics')" class="overview-trend" :class="{ 'overview-trend--divided': hasPermission('dashboard:overview') }">
                        <el-alert v-if="statisticsFailed" type="error" :title="t('home.dashboard.statisticsLoadFailed')" :closable="false" show-icon>
                            <template #default>
                                <el-button link type="primary" :loading="dashboardLoading" @click="refreshDashboard">{{ t('home.dashboard.retry') }}</el-button>
                            </template>
                        </el-alert>
                        <template v-else>
                            <h3 class="panel-title">{{ t('home.dashboard.trend.title') }}</h3>
                            <el-skeleton v-if="(dashboardLoading || statisticsRefreshing) && !dashboardStatistics" class="trend-skeleton" :rows="6" animated />
                            <div v-else-if="statisticsTrendDays.length" ref="trendChartRef" class="dashboard-chart dashboard-chart--trend"></div>
                            <div v-else class="dashboard-empty">{{ t('home.dashboard.trend.empty') }}</div>
                        </template>
                    </div>
                </section>

                <section class="dashboard-panel personal-panel" aria-labelledby="dashboard-work-title">
                    <header class="dashboard-panel__header">
                        <h2 id="dashboard-work-title" class="section-title">{{ t('home.dashboard.myWork') }}</h2>
                    </header>
                    <todo-card class="personal-panel__item personal-panel__item--todos" />
                    <recent-activity-panel
                        class="personal-panel__item personal-panel__item--activity"
                        :items="activities"
                        :loading="personalLoading"
                        :error="personalFailed"
                        :can-view-list="true"
                        :can-view-detail="true"
                        @view="openActivity"
                        @view-all="openActivityList"
                        @retry="refreshDashboard"
                    />
                </section>
            </div>

            <template v-if="hasPermission('dashboard:statistics') && !statisticsFailed">
                <section class="diagnostics" aria-labelledby="dashboard-diagnostics-title">
                    <h2 id="dashboard-diagnostics-title" class="section-title">{{ t('home.dashboard.diagnostics') }}</h2>
                    <div class="diagnostics-grid">
                        <section class="dashboard-panel diagnostics-panel" aria-labelledby="dashboard-latency-title">
                            <header class="dashboard-panel__header">
                                <h3 id="dashboard-latency-title" class="panel-title">{{ t('home.dashboard.responseTime.title') }}</h3>
                                <span v-if="responseTimeAvgText" class="panel-meta">{{ responseTimeAvgText }}</span>
                            </header>
                            <el-skeleton v-if="(dashboardLoading || statisticsRefreshing) && !dashboardStatistics" class="diagnostics-skeleton" :rows="4" animated />
                            <div v-else-if="hasResponseTime" ref="responseTimeChartRef" class="dashboard-chart dashboard-chart--latency"></div>
                            <div v-else class="dashboard-empty">{{ t('home.dashboard.responseTime.empty') }}</div>
                        </section>

                        <section class="dashboard-panel diagnostics-panel" aria-labelledby="dashboard-errors-title">
                            <header class="dashboard-panel__header">
                                <h3 id="dashboard-errors-title" class="panel-title">{{ t('home.dashboard.errorCodes.title') }}</h3>
                            </header>
                            <el-skeleton v-if="(dashboardLoading || statisticsRefreshing) && !dashboardStatistics" class="diagnostics-skeleton" :rows="4" animated />
                            <div v-else-if="hasErrorCodes" class="error-codes-distribution">
                                <div class="error-codes-ring">
                                    <div ref="errorCodesChartRef" class="dashboard-chart dashboard-chart--errors" aria-hidden="true"></div>
                                    <div class="error-codes-total" aria-live="polite" aria-atomic="true">
                                        <strong>{{ visibleErrorTotal }}</strong>
                                        <span>{{ t('home.dashboard.errorCodes.visibleTotal') }}</span>
                                    </div>
                                </div>
                                <div class="error-codes-legend" role="group" aria-labelledby="dashboard-errors-title">
                                    <button
                                        v-for="item in errorCodeLegend"
                                        :key="item.status_code"
                                        type="button"
                                        :aria-label="`${item.status_code} · ${item.countLabel} · ${item.share}`"
                                        :aria-pressed="item.visible"
                                        @click="toggleErrorCode(item.status_code)"
                                    >
                                        <span
                                            class="error-codes-legend__dot"
                                            :style="{ '--status-light': item.colors.light, '--status-dark': item.colors.dark }"
                                            aria-hidden="true"
                                        ></span>
                                        <span>{{ item.status_code }}</span>
                                        <span class="error-codes-legend__count">{{ item.countLabel }}</span>
                                        <span class="error-codes-legend__share">{{ item.share }}</span>
                                    </button>
                                </div>
                            </div>
                            <div v-else class="dashboard-empty">{{ t('home.dashboard.errorCodes.empty') }}</div>
                        </section>
                    </div>
                </section>

                <section class="dashboard-panel storage-panel" aria-labelledby="dashboard-storage-title">
                    <header class="dashboard-panel__header">
                        <h2 id="dashboard-storage-title" class="section-title">{{ t('home.dashboard.storage.title') }}</h2>
                    </header>
                    <el-skeleton v-if="dashboardLoading && !dashboardStatistics" class="section-skeleton" :rows="3" animated />
                    <div v-else-if="hasStorage" class="storage-block">
                        <dl class="storage-summary">
                            <div class="storage-summary-row">
                                <dt>{{ t('home.dashboard.storage.totalCount') }}</dt>
                                <dd>{{ storageStats!.total_count }}</dd>
                            </div>
                            <div class="storage-summary-row">
                                <dt>{{ t('home.dashboard.storage.totalSize') }}</dt>
                                <dd>{{ formatFileSize(storageStats!.total_size_bytes) }}</dd>
                            </div>
                        </dl>
                        <div class="storage-bytype">
                            <h3 class="storage-bytype-title">{{ t('home.dashboard.storage.byType') }}</h3>
                            <div v-for="item in storageByType" :key="item.file_type" class="storage-bytype-row">
                                <span class="storage-bytype-name">{{ item.label }}</span>
                                <span class="storage-bytype-count">{{ item.count }}</span>
                                <el-progress class="storage-bytype-bar" :aria-label="item.label" :percentage="item.percentage" :stroke-width="6" :show-text="false" />
                                <span class="storage-bytype-size">{{ formatFileSize(item.size_bytes) }}</span>
                            </div>
                        </div>
                    </div>
                    <div v-else class="dashboard-empty">{{ t('home.dashboard.storage.empty') }}</div>
                </section>
            </template>

            <section v-if="hasPermission('dashboard:monitor')" class="dashboard-panel monitor-card" aria-labelledby="dashboard-monitor-title">
                <header class="dashboard-panel__header">
                    <h2 id="dashboard-monitor-title" class="section-title">{{ t('home.dashboard.serverMonitor') }}</h2>
                    <div class="monitor-header-actions">
                        <span v-if="dashboardMonitor" class="panel-meta">{{ formatUptime(dashboardMonitor.host?.uptime || 0) }}</span>
                        <el-button
                            data-testid="dashboard-monitor-refresh"
                            text
                            circle
                            size="small"
                            :loading="monitorLoading"
                            :aria-label="t('home.dashboard.refresh')"
                            :title="t('home.dashboard.refresh')"
                            @click="fetchMonitor"
                        >
                            <i-ep-refresh v-if="!monitorLoading" />
                        </el-button>
                    </div>
                </header>
                <el-skeleton v-if="monitorLoading && !dashboardMonitor" class="section-skeleton" :rows="4" animated />
                <div v-else-if="monitorFailed" class="monitor-state">
                    <el-alert type="error" :title="t('home.dashboard.monitorLoadFailed')" :closable="false" show-icon>
                        <template #default>
                            <el-button link type="primary" :loading="monitorLoading" @click="fetchMonitor">{{ t('home.dashboard.retry') }}</el-button>
                        </template>
                    </el-alert>
                </div>
                <div v-else-if="dashboardMonitor" class="monitor-grid">
                    <div v-for="item in monitorUsage" :key="item.label" class="monitor-stat">
                        <h3 class="monitor-stat-label">{{ item.label }}</h3>
                        <div class="monitor-stat-reading">
                            <strong>{{ Math.round(item.percentage) }}%</strong>
                            <span class="panel-meta">{{ item.detail }}</span>
                        </div>
                        <el-progress :aria-label="item.label" :percentage="Math.round(item.percentage)" :color="getProgressColor(item.percentage)" :stroke-width="5" :show-text="false" />
                    </div>
                    <div class="monitor-stat">
                        <h3 class="monitor-stat-label">{{ t('system.monitor.load') }}</h3>
                        <div class="monitor-load-grid">
                            <div class="monitor-load-item">
                                <strong>{{ (dashboardMonitor.host?.load?.load1 || 0).toFixed(2) }}</strong>
                                <span>1 min</span>
                            </div>
                            <div class="monitor-load-item">
                                <strong>{{ (dashboardMonitor.host?.load?.load5 || 0).toFixed(2) }}</strong>
                                <span>5 min</span>
                            </div>
                            <div class="monitor-load-item">
                                <strong>{{ (dashboardMonitor.host?.load?.load15 || 0).toFixed(2) }}</strong>
                                <span>15 min</span>
                            </div>
                        </div>
                    </div>
                </div>
                <div v-else class="dashboard-empty">{{ t('home.dashboard.monitorEmpty') }}</div>
            </section>
        </div>
    </div>
</template>

<script setup lang="ts">
import { DashboardMetricKind, FileKind, enumKey } from '@/constants/businessEnums'
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { fetchDashboardOverview, fetchDashboardPersonal, fetchDashboardStatistics, type DashboardActivityItem, type DashboardOverview, type DashboardPersonal, type DashboardStatistics } from '@/modules/dashboard/service'
import { getDashboardMonitor, type DashboardMonitor, type DashboardStatisticsQuery } from '@/api/dashboard'
import RecentActivityPanel from '@/views/home/components/RecentActivityPanel.vue'
import TodoCard from '@/views/home/components/TodoCard.vue'
import WelcomeClock from '@/views/home/components/WelcomeClock.vue'
import { useAuthStore } from '@/stores/auth'
import { useSettingStore } from '@/stores/setting'
import { hasPermission } from '@/utils/auth'
import { formatFileSize } from '@/utils/helper'
import { Logger } from '@/utils/logger'
import { useIntervalPolling } from '@/composables/useIntervalPolling'
import type { DashboardChart } from '@/modules/dashboard/echarts'

type InitDashboardChart = (el: HTMLElement) => DashboardChart
let initChart: InitDashboardChart | null = null
let chartModuleLoading: Promise<void> | null = null

const { t } = useI18n()
const router = useRouter()
const settingStore = useSettingStore()
let isMounted = false

const username = ref('')
const loginTime = ref('')
const lastLoginIP = ref('')
const dashboardLoading = ref(false)
const statisticsRefreshing = ref(false)
const personalLoading = ref(false)
const personalFailed = ref(false)
const overviewFailed = ref(false)
const statisticsFailed = ref(false)
const monitorLoading = ref(false)
const monitorFailed = ref(false)
const dashboardPersonal = ref<DashboardPersonal | null>(null)
const dashboardOverview = ref<DashboardOverview | null>(null)
const dashboardStatistics = ref<DashboardStatistics | null>(null)
const dashboardMonitor = ref<DashboardMonitor | null>(null)
const trendChartRef = ref<HTMLDivElement>()
const responseTimeChartRef = ref<HTMLDivElement>()
const errorCodesChartRef = ref<HTMLDivElement>()
const hiddenErrorCodes = shallowRef<ReadonlySet<number>>(new Set())
let trendChart: DashboardChart | null = null
let responseTimeChart: DashboardChart | null = null
let errorCodesChart: DashboardChart | null = null
const metricSkeletons = [1, 2, 3, 4]

type StatisticsRangePreset = '7d' | '30d' | 'custom'

const MAX_STATISTICS_RANGE_DAYS = 90
const statisticsRangePreset = ref<StatisticsRangePreset>('7d')
const customStatisticsRange = ref<[string, string] | null>(null)

const formatStatisticsDate = (date: Date) => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

const createPresetStatisticsQuery = (days: number): DashboardStatisticsQuery => {
    const end = new Date()
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1))
    return { start_date: formatStatisticsDate(start), end_date: formatStatisticsDate(end) }
}

const statisticsRangeDays = (range: [string, string]) => {
    const start = Date.parse(`${range[0]}T00:00:00Z`)
    const end = Date.parse(`${range[1]}T00:00:00Z`)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0
    return Math.floor((end - start) / 86400000) + 1
}

const statisticsQuery = computed<DashboardStatisticsQuery | null>(() => {
    if (statisticsRangePreset.value === '7d') return createPresetStatisticsQuery(7)
    if (statisticsRangePreset.value === '30d') return createPresetStatisticsQuery(30)
    const range = customStatisticsRange.value
    if (!range || statisticsRangeDays(range) < 1 || statisticsRangeDays(range) > MAX_STATISTICS_RANGE_DAYS) return null
    return { start_date: range[0], end_date: range[1] }
})

const metricMeta = computed<Record<string, { tone: string; title: string }>>(() => ({
    [DashboardMetricKind.users]: { tone: 'is-blue', title: t('home.dashboard.metrics.users') },
    [DashboardMetricKind.requests]: { tone: 'is-green', title: t('home.dashboard.metrics.requests') },
    [DashboardMetricKind.errors]: { tone: 'is-orange', title: t('home.dashboard.metrics.errors') },
    [DashboardMetricKind.tasks]: { tone: 'is-blue', title: t('home.dashboard.metrics.tasks') },
}))

const metricCards = computed(() => {
    return (dashboardOverview.value?.metrics || [])
        .filter((item) => metricMeta.value[item.key])
        .map((item) => ({
            ...item,
            title: metricMeta.value[item.key].title,
            tone: metricMeta.value[item.key].tone,
            tagType: item.type || 'info',
        }))
})

const shortcuts = computed(() =>
    [
        { key: 'users', label: t('home.dashboard.shortcut.users'), path: '/permission/admin-user-list', permissions: ['adminUser:list'] },
        { key: 'roles', label: t('home.dashboard.shortcut.roles'), path: '/permission/role-list', permissions: ['role:list'] },
        { key: 'menus', label: t('home.dashboard.shortcut.menus'), path: '/permission/menu-list', permissions: ['menu:list'] },
        { key: 'logs', label: t('home.dashboard.shortcut.logs'), path: '/my-request-log' },
        { key: 'config', label: t('home.dashboard.shortcut.config'), path: '/system/config', permissions: ['sysConfig:list', 'storage:config', 'sms:config', 'requestLog:maskConfig'] },
        { key: 'tasks', label: t('home.dashboard.shortcut.tasks'), path: '/task/center', permissions: ['task:list'] },
        { key: 'profile', label: t('home.dashboard.shortcut.profile'), path: '/profile' },
    ]
        .filter((item) => !item.permissions || item.permissions.some((permission) => hasPermission(permission)))
        .map((item) => {
            const characters = Array.from(item.label)
            return { ...item, displayLabel: characters.length > 6 ? characters.slice(0, 6).join('') + '…' : item.label }
        })
)

const activities = computed(() => (dashboardPersonal.value?.activities || []).slice(0, 5))
const trendSeriesNames = computed(() => ({
    requests: t('home.dashboard.trend.series.requests'),
    errors: t('home.dashboard.trend.series.errors'),
    logins: t('home.dashboard.trend.series.logins'),
}))

const statisticsTrendDays = computed(() => dashboardStatistics.value?.trend.days || [])
const responseTimeStats = computed(() => dashboardStatistics.value?.response_time)
const errorCodeStats = computed(() => {
    // 1. 优先从 statistics.errors.status_codes 获取
    const fromErrors = dashboardStatistics.value?.errors.status_codes
    if (fromErrors && fromErrors.length > 0) return fromErrors

    // 2. 兜底从 overview.error_codes 获取
    return dashboardOverview.value?.error_codes || []
})
const clientErrorColors = [
    { light: '#4e6fbc', dark: '#91adf0' },
    { light: '#477d91', dark: '#88b9c6' },
    { light: '#746abb', dark: '#b3a9ec' },
    { light: '#507f74', dark: '#82c4b2' },
    { light: '#8c9dc9', dark: '#bccbed' },
]
const serverErrorColors = [
    { light: '#b44f67', dark: '#ed9bab' },
    { light: '#c06477', dark: '#e58ea4' },
    { light: '#a34f6a', dark: '#e7a8bc' },
]
const rankedErrorCodes = computed(() =>
    [...errorCodeStats.value]
        .sort((a, b) => b.count - a.count || a.status_code - b.status_code)
        .map((item) => {
            const palette = item.status_code >= 500 ? serverErrorColors : clientErrorColors
            return { ...item, colors: palette[item.status_code % palette.length] ?? palette[0] }
        })
)
const visibleErrorCodes = computed(() => rankedErrorCodes.value.filter((item) => !hiddenErrorCodes.value.has(item.status_code)))
const visibleErrorTotal = computed(() => visibleErrorCodes.value.reduce((sum, item) => sum + item.count, 0))
const errorShareFormatter = computed(() => new Intl.NumberFormat(settingStore.locale, { style: 'percent', maximumFractionDigits: 1 }))
const formatErrorShare = (count: number) => {
    const total = visibleErrorTotal.value
    return errorShareFormatter.value.format(total > 0 ? count / total : 0)
}
const errorCodeLegend = computed(() => rankedErrorCodes.value.map((item) => {
    const visible = !hiddenErrorCodes.value.has(item.status_code)
    return {
        ...item,
        visible,
        countLabel: t('home.dashboard.errorCodes.count', item.count),
        share: formatErrorShare(visible ? item.count : 0),
    }
}))
const storageStats = computed(() => dashboardStatistics.value?.storage)

const hasResponseTime = computed(() => {
    const stats = responseTimeStats.value
    return !!stats && Array.isArray(stats.buckets) && stats.buckets.some((b) => b.count > 0)
})
const hasErrorCodes = computed(() => errorCodeStats.value.some((item) => item.count > 0))
const hasStorage = computed(() => {
    const s = storageStats.value
    return !!s && (Number(s.total_count) > 0 || Number(s.total_size_bytes) > 0)
})
const responseTimeAvgText = computed(() => {
    const avg = responseTimeStats.value?.avg_ms
    if (avg === undefined || avg === null) return ''
    return `${t('home.dashboard.responseTime.avg')}: ${Number(avg).toFixed(0)} ms`
})

const localizeBucketLabel = (label: string) => {
    const key = `home.dashboard.responseTime.buckets.${label}`
    const translated = t(key)
    return translated === key ? label : translated
}

const storageByType = computed(() => {
    const s = storageStats.value
    if (!s) return []
    const total = Number(s.total_size_bytes) || 0
    return (s.by_type || []).map((item) => ({
        ...item,
        label: t(`system.file.fileTypes.${enumKey(FileKind, item.file_type) || 'other'}`),
        percentage: total > 0 ? Math.min(100, Math.round((Number(item.size_bytes) / total) * 100)) : 0,
    }))
})

// 服务器监控相关
const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

const formatUptime = (seconds: number): string => {
    if (seconds === 0) return '-'
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)

    const parts = []
    if (days > 0) parts.push(t('system.monitor.uptimeDays', { days }))
    if (hours > 0) parts.push(t('system.monitor.uptimeHours', { hours }))
    if (minutes > 0) parts.push(t('system.monitor.uptimeMinutes', { minutes }))
    return parts.join(' ') || t('system.monitor.uptimeJustStarted')
}

const monitorUsage = computed(() => {
    const host = dashboardMonitor.value?.host
    return [
        {
            label: t('system.monitor.cpu'),
            percentage: host?.cpu?.usage_percent || 0,
            detail: t('system.monitor.cpuCores', { cores: host?.cpu?.cores || 0 }),
        },
        {
            label: t('system.monitor.memory'),
            percentage: host?.memory?.usage_percent || 0,
            detail: `${formatBytes(host?.memory?.used || 0)} / ${formatBytes(host?.memory?.total || 0)}`,
        },
        {
            label: t('system.monitor.disk'),
            percentage: host?.disk?.usage_percent || 0,
            detail: `${formatBytes(host?.disk?.used || 0)} / ${formatBytes(host?.disk?.total || 0)}`,
        },
    ]
})

const getProgressColor = (percentage: number): string => {
    if (percentage >= 90) return '#f56c6c'
    if (percentage >= 70) return '#e6a23c'
    return 'var(--dashboard-accent)'
}

const fetchMonitor = async () => {
    if (!isMounted || !hasPermission('dashboard:monitor') || monitorLoading.value) return
    monitorLoading.value = true
    try {
        const res = await getDashboardMonitor()
        if (isMounted) {
            dashboardMonitor.value = res
            monitorFailed.value = false
        }
    } catch (error) {
        if (isMounted) monitorFailed.value = true
        Logger.warn('获取服务器监控数据失败', error)
    } finally {
        if (isMounted) monitorLoading.value = false
    }
}

const monitorPolling = useIntervalPolling(
    async () => {
        await fetchMonitor()
    },
    {
        interval: 15000,
        pauseWhenHidden: true,
        when: () => isMounted && hasPermission('dashboard:monitor') && !monitorLoading.value,
    }
)

const toDisplayText = (value: unknown, fallback: string) => {
    return typeof value === 'string' && value.trim() ? value : fallback
}

const resolveLoginTime = (value: unknown) => {
    const fallback = loginTime.value || t('home.unknown')
    return toDisplayText(value, fallback)
}

const syncUserInfo = () => {
    const authStore = useAuthStore()
    const userInfo = authStore.userInfo || {}

    username.value = toDisplayText(userInfo.nickname, toDisplayText(userInfo.username, t('home.unknownUser')))
    loginTime.value = resolveLoginTime(dashboardPersonal.value?.user_login?.last_login || userInfo.last_login)
    lastLoginIP.value = toDisplayText(dashboardPersonal.value?.user_login?.last_ip || userInfo.last_ip, t('home.unknown'))
}

const refreshDashboard = async () => {
    dashboardLoading.value = true
    personalLoading.value = true
    overviewFailed.value = false
    try {
        const canViewOverview = hasPermission('dashboard:overview')

        const personalPromise = fetchDashboardPersonal()
        const overviewPromise = canViewOverview ? fetchDashboardOverview() : Promise.resolve(null)
        const [personalResult, overviewResult] = await Promise.allSettled([personalPromise, overviewPromise, loadStatistics()])

        if (personalResult.status === 'fulfilled') {
            dashboardPersonal.value = personalResult.value
            personalFailed.value = false
        } else {
            dashboardPersonal.value = null
            personalFailed.value = true
            Logger.warn('获取个人仪表盘数据失败', personalResult.reason)
        }

        if (canViewOverview && overviewResult.status === 'fulfilled') {
            dashboardOverview.value = overviewResult.value
            overviewFailed.value = false
        } else {
            dashboardOverview.value = null
            if (canViewOverview && overviewResult.status === 'rejected') {
                overviewFailed.value = true
                Logger.warn('获取仪表盘概览失败', overviewResult.reason)
            }
        }

    } catch (error) {
        dashboardPersonal.value = null
        personalFailed.value = true
        dashboardOverview.value = null
        overviewFailed.value = hasPermission('dashboard:overview')
        Logger.warn('获取仪表盘数据失败', error)
    } finally {
        dashboardLoading.value = false
        personalLoading.value = false
    }
    syncUserInfo()
    // 首页数据就绪和监控轮询无需等待图表模块下载。
    void updateCharts().catch((error) => Logger.warn('渲染仪表盘图表失败', error))
}

let statisticsRequest = 0
const loadStatistics = async () => {
    const query = statisticsQuery.value
    if (!isMounted || !hasPermission('dashboard:statistics') || !query) return
    const request = ++statisticsRequest
    statisticsRefreshing.value = true
    statisticsFailed.value = false
    try {
        const result = await fetchDashboardStatistics(query)
        if (request !== statisticsRequest || !isMounted) return
        dashboardStatistics.value = result
    } catch (error) {
        if (request !== statisticsRequest || !isMounted) return
        statisticsFailed.value = true
        Logger.warn('获取仪表盘统计失败', error)
    } finally {
        if (request === statisticsRequest) statisticsRefreshing.value = false
    }
    return true
}

const refreshStatistics = async () => {
    if (await loadStatistics()) await updateCharts()
}

const selectStatisticsRange = async (preset: StatisticsRangePreset) => {
    statisticsRangePreset.value = preset
    if (preset !== 'custom') await refreshStatistics()
}

const handleCustomStatisticsRangeChange = async (range: [string, string] | null) => {
    customStatisticsRange.value = range
    if (!range) return
    const days = statisticsRangeDays(range)
    if (days < 1 || days > MAX_STATISTICS_RANGE_DAYS) {
        ElMessage.warning(t('home.dashboard.range.maxDays', { count: MAX_STATISTICS_RANGE_DAYS }))
        return
    }
    await refreshStatistics()
}

const disableFutureStatisticsDate = (date: Date) => {
    const today = new Date()
    return date.getTime() > new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999).getTime()
}

const updateCharts = async () => {
    await nextTick()
    if (!isMounted) return
    if (!initChart && hasPermission('dashboard:statistics') && (trendChartRef.value || responseTimeChartRef.value || errorCodesChartRef.value)) {
        await ensureEcharts()
        if (!isMounted) return
    }
    initTrendChart()
    initResponseTimeChart()
    initErrorCodesChart()
}

const goShortcut = (path: string) => {
    router.push(path)
}

const openActivityList = () => {
    router.push('/my-request-log')
}

const openActivity = (item: DashboardActivityItem) => {
    const detailId = Number(item.request_log_id || item.key)
    if (Number.isInteger(detailId) && detailId > 0) {
        router.push({ path: '/my-request-log', query: { detail: String(detailId) } })
        return
    }

    const query = item.request_id?.trim() ? { request_id: item.request_id.trim() } : undefined
    router.push({ path: '/my-request-log', query })
}

const gridWithAxisLabelBounds = {
    outerBoundsMode: 'same' as const,
    outerBoundsContain: 'axisLabel' as const,
}

const chartTheme = () => {
    const root = typeof document === 'undefined' ? null : document.documentElement
    const dark = root?.classList.contains('dark')
    const element = trendChartRef.value || responseTimeChartRef.value || errorCodesChartRef.value || root
    const styles = element ? window.getComputedStyle(element) : null
    const color = (name: string, fallback: string) => styles?.getPropertyValue(name).trim() || fallback
    return {
        primary: color('--dashboard-accent', dark ? '#91adf0' : '#4568bd'),
        errors: color('--dashboard-chart-errors', dark ? '#eea4ad' : '#b25466'),
        logins: color('--dashboard-chart-logins', dark ? '#82c4b2' : '#3a8277'),
        text: color('--el-text-color-regular', '#606266'),
        muted: color('--el-text-color-secondary', '#909399'),
        split: dark ? '#30343d' : '#ebeef4',
        track: dark ? '#303544' : '#edf0f7',
        surface: color('--el-bg-color-overlay', '#ffffff'),
    }
}

const chartTooltip = (theme: ReturnType<typeof chartTheme>) => ({
    confine: true,
    backgroundColor: theme.surface,
    borderColor: theme.split,
    textStyle: { color: theme.text },
    extraCssText: 'box-shadow: var(--el-box-shadow-light); border-radius: 8px; box-sizing: border-box; max-width: 100%; white-space: normal; overflow-wrap: anywhere;',
})

let resizeObserver: ResizeObserver | null = null

const initResizeObserver = () => {
    if (typeof ResizeObserver === 'undefined') return
    resizeObserver = new ResizeObserver((entries) => {
        window.requestAnimationFrame(() => {
            for (const entry of entries) {
                if (entry.target === trendChartRef.value) {
                    trendChart?.resize()
                } else if (entry.target === responseTimeChartRef.value) {
                    responseTimeChart?.resize()
                } else if (entry.target === errorCodesChartRef.value) {
                    errorCodesChart?.resize()
                }
            }
        })
    })
}

const chartForElement = (chart: DashboardChart | null, element?: HTMLElement) => {
    if (chart) {
        const previous = chart.getDom()
        if (previous === element) return chart
        if (previous) resizeObserver?.unobserve(previous)
        chart.dispose()
    }
    if (!element || !initChart) return null
    resizeObserver?.observe(element)
    return initChart(element)
}

const initTrendChart = () => {
    trendChart = chartForElement(trendChart, trendChartRef.value)
    if (!trendChart) return
    const seriesNames = trendSeriesNames.value
    const theme = chartTheme()
    trendChart.setOption({
        color: [theme.primary, theme.errors, theme.logins],
        tooltip: { trigger: 'axis', axisPointer: { lineStyle: { color: theme.muted, type: 'solid' } }, ...chartTooltip(theme) },
        legend: {
            data: [seriesNames.requests, seriesNames.errors, seriesNames.logins],
            top: 0,
            itemWidth: 16,
            itemHeight: 8,
            itemGap: 16,
            textStyle: { color: theme.text, fontSize: 11 },
        },
        grid: { top: 34, left: 0, right: 2, bottom: 0, ...gridWithAxisLabelBounds },
        xAxis: {
            type: 'category',
            boundaryGap: false,
            data: statisticsTrendDays.value.map((day) => day.date),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: theme.muted, fontSize: 11, hideOverlap: true },
        },
        yAxis: {
            type: 'value',
            axisLine: { show: false },
            minInterval: 1,
            axisLabel: { color: theme.muted, fontSize: 11 },
            splitLine: { lineStyle: { color: theme.split } },
        },
        series: [
            {
                name: seriesNames.requests,
                type: 'line',
                smooth: true,
                showSymbol: false,
                lineStyle: { width: 1.8, type: 'solid' },
                areaStyle: { opacity: 0.025 },
                emphasis: { focus: 'series' },
                data: statisticsTrendDays.value.map((day) => day.request_count),
            },
            {
                name: seriesNames.errors,
                type: 'line',
                smooth: true,
                showSymbol: false,
                lineStyle: { width: 1.25, type: 'solid' },
                emphasis: { focus: 'series' },
                data: statisticsTrendDays.value.map((day) => day.error_count),
            },
            {
                name: seriesNames.logins,
                type: 'line',
                smooth: true,
                showSymbol: false,
                lineStyle: { width: 1.25, type: 'solid' },
                emphasis: { focus: 'series' },
                data: statisticsTrendDays.value.map((day) => day.login_count),
            },
        ],
    }, { replaceMerge: ['series'] })
}

const initResponseTimeChart = () => {
    responseTimeChart = chartForElement(responseTimeChart, responseTimeChartRef.value)
    const stats = responseTimeStats.value
    if (!responseTimeChart || !stats) return
    const counts = stats.buckets.map((bucket) => bucket.count)
    const theme = chartTheme()
    responseTimeChart.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: theme.track, opacity: 0.4 } }, ...chartTooltip(theme) },
        grid: { top: 6, left: 0, right: 0, bottom: 2, ...gridWithAxisLabelBounds },
        xAxis: {
            type: 'category',
            data: stats.buckets.map((bucket) => localizeBucketLabel(bucket.label)),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: theme.text, interval: 0, margin: 8, fontSize: 11, width: 46, height: 26, lineHeight: 13, overflow: 'break', lineOverflow: 'truncate' },
        },
        yAxis: {
            type: 'value',
            min: 0,
            max: Math.max(1, ...counts) * 1.16,
            splitNumber: 3,
            axisLabel: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
        },
        series: [
            {
                name: t('home.dashboard.responseTime.count'),
                type: 'bar',
                barWidth: '36%',
                barMaxWidth: 18,
                itemStyle: { color: theme.primary, borderRadius: [4, 4, 0, 0] },
                label: { show: true, position: 'top', color: theme.text, fontSize: 11, fontWeight: 600 },
                data: counts,
            },
        ],
        media: [
            { query: { minWidth: 380 }, option: { xAxis: { axisLabel: { width: 70 } } } },
            { option: { xAxis: { axisLabel: { width: 46 } } } },
        ],
    }, { notMerge: true })
}

const toggleErrorCode = (code: number) => {
    const hidden = new Set(hiddenErrorCodes.value)
    if (!hidden.delete(code)) hidden.add(code)
    hiddenErrorCodes.value = hidden
}

const initErrorCodesChart = () => {
    errorCodesChart = chartForElement(errorCodesChart, errorCodesChartRef.value)
    if (!errorCodesChart) return
    const codes = visibleErrorCodes.value.filter((item) => item.count > 0)
    const dark = document.documentElement.classList.contains('dark')
    const theme = chartTheme()
    errorCodesChart.setOption({
        tooltip: {
            trigger: 'item',
            ...chartTooltip(theme),
            formatter: (point: { name: string; value: number }) => `${point.name}: ${point.value} (${formatErrorShare(point.value)})`,
        },
        series: [{
            type: 'pie',
            radius: ['64%', '88%'],
            label: { show: false },
            labelLine: { show: false },
            showEmptyCircle: true,
            emptyCircleStyle: { color: theme.track },
            itemStyle: { borderColor: theme.surface, borderWidth: codes.length > 1 ? 2 : 0 },
            emphasis: { scaleSize: 3 },
            data: codes.map((item) => ({
                name: String(item.status_code),
                value: item.count,
                itemStyle: { color: dark ? item.colors.dark : item.colors.light },
            })),
        }],
    }, { notMerge: true })
}

const ensureEcharts = () => {
    chartModuleLoading ??= import('@/modules/dashboard/echarts')
        .then(({ initDashboardChart }) => {
            initChart = initDashboardChart
        })
        .catch((error) => Logger.warn('加载仪表盘图表模块失败', error))
        .finally(() => {
            chartModuleLoading = null
        })
    return chartModuleLoading
}

onMounted(async () => {
    isMounted = true
    initResizeObserver()
    await nextTick()
    if (!isMounted) return
    const canViewMonitor = hasPermission('dashboard:monitor')
    await Promise.all([refreshDashboard(), canViewMonitor ? fetchMonitor() : Promise.resolve()])
    if (!isMounted) return
    if (canViewMonitor) {
        monitorPolling.start()
    }
})

onUnmounted(() => {
    isMounted = false
    resizeObserver?.disconnect()
    resizeObserver = null
    trendChart?.dispose()
    responseTimeChart?.dispose()
    errorCodesChart?.dispose()
    monitorPolling.stop()
})

watch(
    () => settingStore.locale,
    async () => {
        if (isMounted) {
            await refreshDashboard()
        }
    }
)

watch(
    () => settingStore.theme,
    async () => {
        if (isMounted) await updateCharts()
    }
)

watch(hiddenErrorCodes, () => {
    if (isMounted) initErrorCodesChart()
}, { flush: 'post' })
</script>

<style scoped lang="scss">
.dashboard-page {
    color: var(--el-text-color-primary);
}

.dashboard-row {
    margin-bottom: var(--xl-space-4);
}

.welcome-card {
    overflow: hidden;
    background: linear-gradient(135deg, var(--el-bg-color) 50%, var(--el-color-primary-light-9));
}

.welcome-content {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;

    > div:first-child {
        min-width: 0;
        flex: 1;
    }
}

.eyebrow {
    margin: 0 0 var(--xl-space-2);
    color: var(--el-color-primary);
    font-size: var(--xl-font-md);
    font-weight: 600;
}

h1 {
    margin: 0;
    color: var(--el-text-color-primary);
    font-size: 24px;
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: 0;
}

.welcome-desc {
    margin: 10px 0 var(--xl-space-4);
    color: var(--el-text-color-secondary);
    font-size: 14px;
    line-height: 1.7;
}

.login-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--xl-space-2);
}

.welcome-state {
    max-width: 560px;
    margin-top: var(--xl-space-4);
}

@media (max-width: 768px) {
    .welcome-content {
        align-items: flex-start;
        flex-direction: column;
    }

    .welcome-content .el-button {
        width: 100%;
    }
}

.dashboard-layout {
    --dashboard-accent: #4568bd;
    --dashboard-chart-errors: #b25466;
    --dashboard-chart-logins: #3a8277;
    container: dashboard / inline-size;
    display: grid;
    gap: var(--xl-space-4);
    padding-bottom: var(--xl-space-2);
}

:global(html.dark .dashboard-layout) {
    --dashboard-accent: #91adf0;
    --dashboard-chart-errors: #eea4ad;
    --dashboard-chart-logins: #82c4b2;
}

.workspace-board {
    display: grid;
    grid-template-columns: minmax(0, 2.3fr) minmax(358px, 1fr);
    align-items: stretch;
    gap: var(--xl-space-4);
}

.workspace-board > .personal-panel:only-child {
    grid-column: 1 / -1;
}

.dashboard-panel {
    min-width: 0;
    border: 1px solid var(--el-border-color-light);
    border-radius: var(--xl-radius-md);
    background: var(--el-bg-color);
}

.dashboard-panel__header {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--xl-space-2) var(--xl-space-4);
    flex-wrap: wrap;
    min-height: 52px;
    padding: 10px var(--xl-space-4);
    border-bottom: 1px solid var(--el-border-color-lighter);
}

.section-title,
.panel-title {
    margin: 0;
    color: var(--el-text-color-primary);
    font-weight: 600;
    line-height: 1.45;
}

.section-title {
    font-size: var(--xl-font-xl);
}

.panel-title {
    font-size: var(--xl-font-lg);
}

.panel-meta {
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    line-height: 1.45;
}

.dashboard-empty {
    display: grid;
    min-height: 74px;
    align-content: center;
    justify-items: start;
    padding: var(--xl-space-3) var(--xl-space-4);
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-md);
}

.overview-metrics {
    padding: var(--xl-space-4);
}

.overview-metrics > .dashboard-empty,
.overview-trend > .dashboard-empty {
    min-height: 46px;
    padding: 0;
}

.metric-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin-inline: calc(-1 * var(--xl-space-3));
}

.overview-metric {
    min-width: 0;
    padding-inline: var(--xl-space-3);
    border-inline-start: 1px solid var(--el-border-color-lighter);

    &:first-child {
        border-inline-start: 0;
    }

    :deep(.el-statistic__head) {
        margin-bottom: var(--xl-space-1);
    }

    :deep(.el-statistic__content) {
        color: var(--el-text-color-primary);
        font-size: 27px;
        font-variant-numeric: tabular-nums;
        font-weight: 650;
        line-height: 1.25;
        overflow-wrap: anywhere;
    }

    &--requests :deep(.el-statistic__content) {
        color: var(--dashboard-accent);
    }

    :deep(.el-statistic__suffix) {
        margin-left: 2px;
        font-size: 0.78em;
    }
}

.metric-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 20px;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-md);
    line-height: 1.4;
}

.metric-icon,
.shortcut-icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    font-size: var(--xl-font-lg);
}

.metric-icon {
    color: var(--dashboard-accent);

    &.is-green {
        color: var(--el-color-success);
    }

    &.is-orange {
        color: var(--el-color-warning);
    }
}

.metric-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 6px;
    margin-top: var(--xl-space-1);
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
}

.metric-change {
    font-weight: 500;

    &.is-success {
        color: var(--el-color-success-dark-2);
    }

    &.is-danger {
        color: var(--el-color-danger-dark-2);
    }

    &.is-warning {
        color: var(--el-color-warning-dark-2);
    }

    &.is-info {
        color: var(--dashboard-accent);
    }
}

.overview-trend {
    margin-inline: var(--xl-space-4);
    padding: var(--xl-space-3) 0 var(--xl-space-2);

    &--divided {
        border-top: 1px solid var(--el-border-color-lighter);
    }
}

.chart-toolbar {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--xl-space-2);
    min-width: 0;
}

.chart-toolbar__label {
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
}

.chart-toolbar .el-button--primary {
    --el-button-bg-color: var(--dashboard-accent);
    --el-button-border-color: var(--dashboard-accent);
    --el-button-text-color: var(--el-bg-color);
    --el-button-hover-bg-color: var(--dashboard-accent);
    --el-button-hover-border-color: var(--dashboard-accent);
    --el-button-hover-text-color: var(--el-bg-color);
    --el-button-active-bg-color: var(--dashboard-accent);
    --el-button-active-border-color: var(--dashboard-accent);
}

.chart-toolbar .chart-toolbar__date {
    width: 230px;
    max-width: 100%;
}

.trend-skeleton,
.diagnostics-skeleton {
    padding-block: var(--xl-space-4);
}

.dashboard-chart {
    width: 100%;
    height: 160px;

    &--trend {
        height: clamp(230px, 26cqi, 305px);
        margin-top: var(--xl-space-3);
    }

    &--errors {
        height: 32px;
    }
}

.personal-panel__item {
    box-sizing: border-box;
    padding: var(--xl-space-2) var(--xl-space-4);

    & + & {
        border-top: 1px solid var(--el-border-color-lighter);
    }
}

.personal-panel__item--todos {
    block-size: 216px;
}

.personal-panel__item--activity {
    block-size: 292px;
}

.shortcut-card {
    > .dashboard-panel__header {
        min-height: 45px;
        padding-bottom: var(--xl-space-1);
        border-bottom: 0;
    }
}

.shortcut-grid {
    --shortcut-gap: 6px;
    --shortcut-column-width: calc((100% - 7 * var(--shortcut-gap)) / 8);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(132px, var(--shortcut-column-width))), 1fr));
    gap: var(--shortcut-gap);
    padding: var(--xl-space-1) var(--xl-space-2) var(--xl-space-3);
}

.shortcut-btn {
    display: flex;
    align-items: center;
    gap: var(--xl-space-1);
    min-width: 0;
    min-height: 36px;
    margin: 0;
    padding: var(--xl-space-1);
    border: 0;
    border-radius: var(--xl-radius-md);
    color: var(--el-text-color-primary);
    background: var(--el-fill-color-lighter);
    box-shadow: inset 0 0 0 1px var(--el-border-color-extra-light);
    font: inherit;
    font-size: var(--xl-font-sm);
    font-weight: 500;
    line-height: 1.4;
    text-align: start;
    cursor: pointer;

    &:hover,
    &:focus-visible {
        color: var(--dashboard-accent);
        background-color: color-mix(in srgb, var(--dashboard-accent) 8%, var(--el-bg-color));
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dashboard-accent) 22%, var(--el-border-color-lighter));
    }

    &:focus-visible {
        outline: 2px solid var(--dashboard-accent);
        outline-offset: -2px;
    }
}

.shortcut-icon {
    color: var(--dashboard-accent);
    font-size: var(--xl-font-md);
}

.shortcut-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.diagnostics > .section-title {
    margin-bottom: var(--xl-space-2);
}

.diagnostics-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    align-items: stretch;
    gap: var(--xl-space-4);
}

.diagnostics-panel :is(.dashboard-chart, .diagnostics-skeleton) {
    margin-inline: var(--xl-space-4);
    width: calc(100% - 2 * var(--xl-space-4));
}

.diagnostics-panel .dashboard-chart {
    margin-block: var(--xl-space-2);
}

.error-codes-distribution {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 146px), 1fr));
    align-items: center;
    gap: var(--xl-space-3);
    max-width: 440px;
    margin-inline: auto;
    padding: var(--xl-space-2) var(--xl-space-4) var(--xl-space-3);
}

.error-codes-ring {
    position: relative;
    min-width: 0;

    .dashboard-chart--errors {
        width: 100%;
        height: 152px;
        margin: 0;
    }
}

.error-codes-total {
    position: absolute;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 2px;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    pointer-events: none;

    strong {
        max-width: 90px;
        color: var(--el-text-color-primary);
        font-size: 24px;
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        overflow-wrap: anywhere;
        text-align: center;
    }
}

.error-codes-legend {
    display: grid;
    min-width: 0;
    max-height: 152px;
    gap: var(--xl-space-1);
    padding: 2px;
    overflow-y: auto;

    button {
        display: grid;
        grid-template-columns: 8px auto minmax(0, 1fr) 5.5ch;
        align-items: center;
        gap: var(--xl-space-2);
        min-height: 30px;
        padding: 0 var(--xl-space-2);
        border: 0;
        border-radius: var(--xl-radius-sm);
        background: var(--el-fill-color-lighter);
        color: var(--el-text-color-regular);
        font-size: var(--xl-font-sm);
        text-align: start;
        cursor: pointer;

        &:hover {
            background: var(--el-fill-color-light);
        }

        &:focus-visible {
            outline: 2px solid var(--dashboard-accent);
            outline-offset: -2px;
        }

        &[aria-pressed='false'] {
            color: var(--el-text-color-secondary);
            text-decoration: line-through;

            .error-codes-legend__dot {
                border-color: currentColor;
                background: transparent;
            }
        }
    }
}

.error-codes-legend__count {
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
}

.error-codes-legend__count,
.error-codes-legend__share {
    font-variant-numeric: tabular-nums;
    text-align: end;
}

.error-codes-legend__share {
    white-space: nowrap;
}

.error-codes-legend__dot {
    width: 8px;
    height: 8px;
    border: 1px solid transparent;
    border-radius: 50%;
    background: var(--status-light);
}

:global(html.dark .error-codes-legend__dot) {
    background: var(--status-dark);
}

.storage-block {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
    padding: var(--xl-space-4);
}

.storage-summary {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    margin: 0;
    padding-inline-end: var(--xl-space-4);
    border-inline-end: 1px solid var(--el-border-color-lighter);
}

.storage-summary-row {
    display: grid;
    gap: var(--xl-space-1);

    & + & {
        border-inline-start: 1px solid var(--el-border-color-lighter);
        padding-inline-start: var(--xl-space-3);
    }

    dt {
        color: var(--el-text-color-secondary);
        font-size: var(--xl-font-md);
    }

    dd {
        margin: 0;
        color: var(--el-text-color-primary);
        font-size: 24px;
        font-variant-numeric: tabular-nums;
        font-weight: 650;
        line-height: 1.3;
        overflow-wrap: anywhere;
    }
}

.storage-bytype {
    min-width: 0;
    padding-inline-start: var(--xl-space-4);
}

.storage-bytype-title,
.monitor-stat-label {
    margin: 0 0 var(--xl-space-2);
    color: var(--el-text-color-primary);
    font-size: var(--xl-font-md);
    font-weight: 600;
    line-height: 1.45;
}

.storage-bytype-row {
    display: grid;
    grid-template-columns: minmax(72px, 1fr) minmax(28px, max-content) minmax(48px, 3fr) minmax(60px, max-content);
    align-items: center;
    gap: var(--xl-space-2);
    margin-top: var(--xl-space-2);
    color: var(--el-text-color-regular);
    font-size: var(--xl-font-sm);
}

.storage-bytype-count,
.storage-bytype-size {
    font-variant-numeric: tabular-nums;
    text-align: end;
}

.storage-bytype-name {
    overflow-wrap: anywhere;
}

.storage-bytype-bar {
    min-width: 0;
    --el-color-primary: var(--dashboard-accent);
}

.storage-bytype-bar :deep(.el-progress-bar),
.monitor-stat :deep(.el-progress-bar) {
    padding-right: 0;
    margin-right: 0;
}

.monitor-header-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--xl-space-2);
}

.monitor-state,
.section-skeleton {
    padding: var(--xl-space-4);
}

.monitor-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    padding: var(--xl-space-4) var(--xl-space-1);
}

.monitor-stat {
    min-width: 0;
    padding-inline: var(--xl-space-3);
    border-inline-start: 1px solid var(--el-border-color-lighter);

    &:first-child {
        border-inline-start: 0;
    }
}

.monitor-stat-reading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 2px var(--xl-space-2);
    margin-bottom: var(--xl-space-2);
}

.monitor-stat-reading strong,
.monitor-load-item strong {
    color: var(--el-text-color-primary);
    font-size: 24px;
    font-variant-numeric: tabular-nums;
    font-weight: 650;
    line-height: 1.25;
}

.monitor-load-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--xl-space-2);
}

.monitor-load-item {
    display: grid;
    gap: var(--xl-space-1);
    font-size: var(--xl-font-sm);
    color: var(--el-text-color-secondary);

    strong {
        font-size: clamp(14px, 1.7cqi, 19px);
        overflow-wrap: anywhere;
    }
}

@container dashboard (width > 890px) {
    .workspace-overview {
        display: flex;
        flex-direction: column;
    }

    .overview-trend {
        display: flex;
        flex: 1;
        flex-direction: column;
    }

    .dashboard-chart--trend {
        contain: size;
        flex: 1;
        height: auto;
        min-height: 230px;
    }
}

@container dashboard (max-width: 890px) {
    .workspace-board {
        grid-template-columns: minmax(0, 1fr);
    }
}

@container dashboard (max-width: 620px) {
    .diagnostics-grid,
    .storage-block {
        grid-template-columns: minmax(0, 1fr);
    }

    .storage-summary {
        padding-inline-end: 0;
        padding-bottom: var(--xl-space-3);
        border-inline-end: 0;
        border-bottom: 1px solid var(--el-border-color-lighter);
    }

    .storage-bytype {
        padding-inline-start: 0;
        padding-top: var(--xl-space-3);
    }

    .metric-strip,
    .monitor-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        row-gap: var(--xl-space-4);
    }

    .overview-metric:nth-child(odd),
    .monitor-stat:nth-child(odd) {
        border-inline-start: 0;
    }

    .chart-toolbar {
        justify-content: flex-start;
    }
}

@media (pointer: coarse) {
    .shortcut-btn {
        min-height: 44px;
    }
}

@container dashboard (max-width: 360px) {
    .dashboard-panel__header,
    .overview-metrics,
    .personal-panel__item,
    .storage-block {
        padding-inline: var(--xl-space-3);
    }

    .overview-trend {
        margin-inline: var(--xl-space-3);
    }

    .storage-bytype-row {
        grid-template-columns: minmax(52px, 1fr) minmax(22px, max-content) minmax(32px, 2fr) minmax(50px, max-content);
        gap: 6px;
    }
}
</style>
