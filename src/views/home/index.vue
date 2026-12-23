<template>
    <div ref="dashboard" class="dashboard-page">
        <div class="dashboard-layout">
            <section class="dashboard-panel shortcut-card" :class="{ 'is-expanded': detailsExpanded }">
                <div class="welcome-content">
                    <div class="welcome-heading">
                        <div class="welcome-title">
                            <h1>{{ t('home.dashboard.today') }}</h1>
                            <span>{{ t('home.dashboard.greeting', { name: username }) }}</span>
                        </div>
                        <button v-if="compact" class="welcome-toggle" type="button" aria-controls="dashboard-details" :aria-expanded="detailsExpanded" @click="detailsExpanded = !detailsExpanded">
                            {{ t(detailsExpanded ? 'home.dashboard.less' : 'home.dashboard.more') }}
                            <i-ep-arrow-down aria-hidden="true" />
                        </button>
                    </div>
                    <div v-show="!compact || detailsExpanded" id="dashboard-details" class="welcome-details">
                        <div class="login-meta">
                            <span>{{ t('home.loginTime') }}<strong>{{ loginTime }}</strong></span>
                            <span>{{ t('home.lastLoginIp') }}<strong>{{ lastLoginIP }}</strong></span>
                        </div>
                        <WelcomeClock v-model="settingStore.welcomeClockMode" :locale="settingStore.locale" />
                    </div>
                    <el-alert v-if="personalFailed && !personalLoading" class="welcome-state" type="error" :title="t('home.dashboard.personalLoadFailed')" :closable="false" show-icon>
                        <template #default>
                            <el-button link type="primary" :loading="personalLoading" @click="refreshDashboard">{{ t('home.dashboard.retry') }}</el-button>
                        </template>
                    </el-alert>
                </div>
                <nav class="shortcut-grid" :aria-label="t('home.dashboard.shortcuts')">
                    <button v-for="item in visibleShortcuts" :key="item.key" type="button" class="shortcut-btn" :title="item.label" :aria-label="item.label" @click="goShortcut(item.path)">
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
                </nav>
            </section>

            <div class="workspace-board">
                <section v-if="hasPermission('dashboard:overview') || hasPermission('dashboard:statistics')" class="dashboard-panel workspace-overview">
                    <div v-if="hasPermission('dashboard:overview')" class="overview-metrics">
                        <header class="overview-heading">
                            <h2 class="section-title">{{ t('home.dashboard.todayMetrics') }}</h2>
                            <span class="panel-meta">{{ t('home.dashboard.globalTitle') }}</span>
                        </header>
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
                                <el-statistic :title="item.title" :value="item.value" :suffix="item.suffix" :precision="item.key === DashboardMetricKind.tasks && !Number.isInteger(item.value) ? 1 : 0">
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
                                    <span>{{ t(item.key === DashboardMetricKind.tasks ? 'home.dashboard.metrics.completion' : 'home.dashboard.metrics.compareYesterday') }}</span>
                                    <span v-if="item.key !== DashboardMetricKind.tasks" class="metric-change" :class="'is-' + item.tagType">{{ item.change }}</span>
                                </div>
                            </div>
                        </div>
                        <div v-else class="dashboard-empty">{{ t('home.dashboard.noMetrics') }}</div>
                    </div>

                    <header v-if="hasPermission('dashboard:statistics')" class="trend-heading">
                        <h2 id="dashboard-overview-title" class="section-title">{{ t('home.dashboard.trend.title') }}</h2>
                        <div class="chart-toolbar" role="group" :aria-label="t('home.dashboard.range.label')">
                            <el-button-group>
                                <el-button data-testid="dashboard-range-7d" :aria-pressed="statisticsRangePreset === '7d'" :type="statisticsRangePreset === '7d' ? 'primary' : 'default'" @click="selectStatisticsRange('7d')">
                                    {{ t('home.dashboard.range.sevenDays') }}
                                </el-button>
                                <el-button data-testid="dashboard-range-30d" :aria-pressed="statisticsRangePreset === '30d'" :type="statisticsRangePreset === '30d' ? 'primary' : 'default'" @click="selectStatisticsRange('30d')">
                                    {{ t('home.dashboard.range.thirtyDays') }}
                                </el-button>
                                <el-button data-testid="dashboard-range-custom" :aria-pressed="statisticsRangePreset === 'custom'" :type="statisticsRangePreset === 'custom' ? 'primary' : 'default'" @click="selectStatisticsRange('custom')">
                                    {{ t('home.dashboard.range.custom') }}
                                </el-button>
                            </el-button-group>
                            <el-button
                                data-testid="dashboard-statistics-refresh"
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
                        <div v-if="statisticsRangePreset === 'custom'" class="custom-range">
                            <template v-if="compact">
                                <el-date-picker
                                    v-for="(label, index) in ['common.date.start', 'common.date.end']"
                                    :key="label"
                                    :model-value="customStatisticsRange?.[index]"
                                    :data-testid="'dashboard-custom-date-' + index"
                                    type="date"
                                    popper-class="dashboard-calendar"
                                    :aria-label="t(label)"
                                    :placeholder="t(label)"
                                    value-format="YYYY-MM-DD"
                                    :clearable="false"
                                    :disabled-date="disableFutureStatisticsDate"
                                    @update:model-value="handleCompactDateChange(index, $event)"
                                />
                            </template>
                            <el-date-picker
                                v-else
                                :model-value="customStatisticsRange"
                                data-testid="dashboard-custom-range"
                                type="daterange"
                                unlink-panels
                                value-format="YYYY-MM-DD"
                                :clearable="false"
                                :disabled-date="disableFutureStatisticsDate"
                                :start-placeholder="t('common.date.start')"
                                :end-placeholder="t('common.date.end')"
                                @update:model-value="handleCustomStatisticsRangeChange"
                            />
                        </div>
                    </header>
                    <div v-if="hasPermission('dashboard:statistics')" class="overview-trend" :aria-busy="statisticsRefreshing">
                        <el-alert v-if="statisticsFailed" type="error" :title="t('home.dashboard.statisticsLoadFailed')" :closable="false" show-icon>
                            <template #default>
                                <el-button link type="primary" :loading="statisticsRefreshing" @click="refreshStatistics">{{ t('home.dashboard.retry') }}</el-button>
                            </template>
                        </el-alert>
                        <div v-else-if="!statisticsQuery" class="dashboard-empty">{{ t('home.dashboard.range.choose', { count: MAX_STATISTICS_RANGE_DAYS }) }}</div>
                        <el-skeleton v-else-if="!dashboardStatistics && (dashboardLoading || statisticsRefreshing)" class="trend-skeleton" :rows="5" animated />
                        <template v-else-if="statisticsTrendDays.length">
                            <div v-if="statisticsTrendDays.length === 1" class="trend-single" aria-live="polite">
                                <span class="panel-meta">{{ statisticsPeriod }}</span>
                                <div v-for="item in trendSeries" :key="item.key" :class="'series-' + item.key">
                                    {{ item.name }}
                                    <strong>{{ formatCount(item.total) }}</strong>
                                </div>
                            </div>
                            <template v-else>
                                <div class="trend-selection">
                                    <div class="series-tabs" role="group" :aria-label="t('home.dashboard.trend.subtitle')">
                                        <button
                                            v-for="item in trendSeries"
                                            :key="item.key"
                                            type="button"
                                            :class="'series-' + item.key"
                                            :data-testid="'dashboard-trend-' + item.key"
                                            :aria-pressed="selectedSeries === item.key"
                                            @click="selectedSeries = item.key"
                                        >
                                            {{ item.name }}
                                            <strong>{{ formatCount(item.total) }}</strong>
                                        </button>
                                        <button type="button" data-testid="dashboard-trend-all" :aria-pressed="selectedSeries === 'all'" @click="selectedSeries = 'all'">
                                            {{ t('home.dashboard.trend.compare') }}
                                        </button>
                                    </div>
                                    <span class="panel-meta">{{ statisticsPeriod }}</span>
                                </div>
                                <div ref="trendChartRef" class="dashboard-chart dashboard-chart--trend" role="img" :aria-label="trendDescription"></div>
                            </template>
                        </template>
                        <div v-else class="dashboard-empty">{{ t('home.dashboard.trend.empty') }}</div>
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
                <section v-if="statisticsQuery" class="diagnostics" aria-labelledby="dashboard-diagnostics-title" :aria-busy="statisticsRefreshing">
                    <div class="diagnostics-heading">
                        <h2 id="dashboard-diagnostics-title" class="section-title">{{ t('home.dashboard.diagnostics') }}</h2>
                        <span class="panel-meta">{{ statisticsPeriod }}</span>
                    </div>
                    <div class="diagnostics-grid">
                        <section class="dashboard-panel diagnostics-panel" aria-labelledby="dashboard-latency-title">
                            <header class="dashboard-panel__header">
                                <h3 id="dashboard-latency-title" class="panel-title">{{ t('home.dashboard.responseTime.title') }}</h3>
                                <span v-if="responseTimeAvgText" class="panel-meta">{{ responseTimeAvgText }}</span>
                            </header>
                            <el-skeleton v-if="(dashboardLoading || statisticsRefreshing) && !dashboardStatistics" class="diagnostics-skeleton" :rows="4" animated />
                            <template v-else-if="hasResponseTime">
                                <div ref="responseTimeChartRef" class="dashboard-chart dashboard-chart--latency" role="img" :aria-label="latencyDescription"></div>
                                <p v-if="fastRequestShare" class="diagnostics-caption latency-share">
                                    {{ t('home.dashboard.responseTime.fastShare') }} <strong>{{ fastRequestShare }}</strong>
                                </p>
                            </template>
                            <div v-else class="dashboard-empty">{{ t('home.dashboard.responseTime.empty') }}</div>
                        </section>

                        <section class="dashboard-panel diagnostics-panel" aria-labelledby="dashboard-errors-title">
                            <header class="dashboard-panel__header">
                                <h3 id="dashboard-errors-title" class="panel-title">{{ t('home.dashboard.errorCodes.title') }}</h3>
                                <span v-if="dashboardStatistics" class="panel-meta http-failures">
                                    {{ t('home.dashboard.errorCodes.failedRequests') }} <strong>{{ formatCount(dashboardStatistics.errors.total) }}</strong>
                                </span>
                            </header>
                            <el-skeleton v-if="(dashboardLoading || statisticsRefreshing) && !dashboardStatistics" class="diagnostics-skeleton" :rows="4" animated />
                            <template v-else-if="hasErrorCodes">
                                <div class="error-codes-legend" role="group" aria-labelledby="dashboard-errors-title">
                                    <button
                                        v-for="item in errorCodeLegend"
                                        :key="item.status_code"
                                        type="button"
                                        :aria-label="`${item.status_code} · ${item.countLabel} · ${item.share}`"
                                        :aria-pressed="item.visible"
                                        @click="toggleErrorCode(item.status_code)"
                                    >
                                        <span class="http-status">{{ item.status_code }}</span>
                                        <span class="http-bar" aria-hidden="true">
                                            <span class="http-bar__fill" :class="{ 'is-server': item.status_code >= 500 }" :style="{ width: item.width + '%' }"></span>
                                        </span>
                                        <span class="error-codes-legend__count">{{ item.countLabel }}</span>
                                        <span class="error-codes-legend__share">{{ item.share }}</span>
                                    </button>
                                </div>
                                <p class="diagnostics-caption error-codes-total" aria-live="polite">
                                    {{ t('home.dashboard.errorCodes.visibleTotal') }} <strong>{{ formatCount(visibleErrorTotal) }}</strong>
                                    <span>{{ t('home.dashboard.errorCodes.scope') }}</span>
                                </p>
                            </template>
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
import dayjs from 'dayjs'
import { useCompactWidth } from '@/composables/useCompactWidth'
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

const dashboard = ref<HTMLElement>()
const compact = useCompactWidth(dashboard, 680)
const detailsExpanded = ref(false)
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
const hiddenErrorCodes = shallowRef<ReadonlySet<number>>(new Set())
let trendChart: DashboardChart | null = null
let responseTimeChart: DashboardChart | null = null
const metricSkeletons = [1, 2, 3, 4]

type StatisticsRangePreset = '7d' | '30d' | 'custom'

const MAX_STATISTICS_RANGE_DAYS = 90
const statisticsRangePreset = ref<StatisticsRangePreset>('7d')
const customStatisticsRange = ref<[string, string] | null>(null)
const statisticsPeriod = computed(() => {
    const stats = dashboardStatistics.value
    if (!stats?.window_start || !stats.window_end) return ''
    // 日期属于服务端统计时区，直接保留 RFC 3339 日期部分。
    const end = stats.window_end.slice(0, 10)
    return stats.window_start === end ? end : `${stats.window_start} – ${end}`
})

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
    if (!range) return null
    const days = statisticsRangeDays(range)
    if (!days || days > MAX_STATISTICS_RANGE_DAYS) return null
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
            return { ...item, displayLabel: settingStore.locale === 'zh-CN' && characters.length > 6 ? characters.slice(0, 6).join('') + '…' : item.label }
        })
)

const visibleShortcuts = computed(() => compact.value && !detailsExpanded.value
    ? shortcuts.value.filter((item) => ['logs', 'tasks', 'profile'].includes(item.key))
    : shortcuts.value)
const activities = computed(() => (dashboardPersonal.value?.activities || []).slice(0, 5))
const countFormatter = computed(() => new Intl.NumberFormat(settingStore.locale))
const formatCount = (count: number) => countFormatter.value.format(count)
const formatChartCount = ({ value }: { value: unknown }) => formatCount(Number(value))
const percentFormatter = computed(() => new Intl.NumberFormat(settingStore.locale, { style: 'percent', maximumFractionDigits: 1 }))

const statisticsTrendDays = computed(() => dashboardStatistics.value?.trend.days || [])
const trendFields = [
    { key: 'requests', field: 'request_count', tone: 'primary' },
    { key: 'errors', field: 'error_count', tone: 'errors' },
    { key: 'logins', field: 'login_count', tone: 'logins' },
] as const
const selectedSeries = ref<(typeof trendFields)[number]['key'] | 'all'>('requests')
const trendSeries = computed(() => trendFields.map((item) => {
    const data = statisticsTrendDays.value.map((day) => day[item.field])
    return {
        ...item,
        name: t(`home.dashboard.trend.series.${item.key}`),
        data,
        total: data.reduce((sum, value) => sum + value, 0),
    }
}))
const displayedSeries = computed(() => trendSeries.value.filter((item) => selectedSeries.value === 'all' || item.key === selectedSeries.value))
const trendDescription = computed(() => displayedSeries.value.map((item) => `${item.name} ${formatCount(item.total)}`).join(' · '))

const responseTimeStats = computed(() => dashboardStatistics.value?.response_time)
// 区间无 HTTP 错误时保留空态，overview.error_codes 只统计今天。
const rankedErrorCodes = computed(() => [...(dashboardStatistics.value?.errors.status_codes || [])]
    .sort((a, b) => b.count - a.count || a.status_code - b.status_code))
const visibleErrorCodes = computed(() => rankedErrorCodes.value.filter((item) => !hiddenErrorCodes.value.has(item.status_code)))
const visibleErrorTotal = computed(() => visibleErrorCodes.value.reduce((sum, item) => sum + item.count, 0))
const errorCodeLegend = computed(() => {
    const max = visibleErrorCodes.value[0]?.count || 0
    const total = visibleErrorTotal.value
    return rankedErrorCodes.value.map((item) => {
        const visible = !hiddenErrorCodes.value.has(item.status_code)
        return {
            ...item,
            visible,
            countLabel: t('home.dashboard.errorCodes.count', item.count),
            width: visible && max ? item.count / max * 100 : 0,
            share: percentFormatter.value.format(visible && total ? item.count / total : 0),
        }
    })
})
const storageStats = computed(() => dashboardStatistics.value?.storage)

const timedRequests = computed(() => responseTimeStats.value?.buckets.reduce((sum, item) => sum + item.count, 0) ?? 0)
const hasResponseTime = computed(() => timedRequests.value > 0)
const fastRequestShare = computed(() => {
    const fast = responseTimeStats.value?.buckets.find((item) => item.label === 'lt_100ms')
    return fast && timedRequests.value ? percentFormatter.value.format(fast.count / timedRequests.value) : ''
})
const hasErrorCodes = computed(() => rankedErrorCodes.value.some((item) => item.count > 0))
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

const latencyDescription = computed(() => responseTimeStats.value?.buckets.map((item) => `${localizeBucketLabel(item.label)} ${formatCount(item.count)}`).join(' · '))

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
    const time = toDisplayText(value, fallback)
    const date = dayjs(time)
    return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : time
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
    if (!isMounted || !hasPermission('dashboard:statistics')) return
    const request = ++statisticsRequest
    const query = statisticsQuery.value
    if (!query) {
        statisticsRefreshing.value = false
        statisticsFailed.value = false
        return true
    }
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
    await refreshStatistics()
}

const handleCustomStatisticsRangeChange = async (range: [string, string] | null) => {
    customStatisticsRange.value = range
    if (range?.[0] && range[1] && !statisticsQuery.value) {
        ElMessage.warning(t(range[1] < range[0] ? 'home.dashboard.range.order' : 'home.dashboard.range.maxDays', { count: MAX_STATISTICS_RANGE_DAYS }))
    }
    await refreshStatistics()
}

const handleCompactDateChange = (index: number, value: string) => {
    const [start, end] = customStatisticsRange.value || ['', '']
    return handleCustomStatisticsRangeChange(index === 0 ? [value, end] : [start, value])
}

const disableFutureStatisticsDate = (date: Date) => {
    const today = new Date()
    return date.getTime() > new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999).getTime()
}

const updateCharts = async () => {
    await nextTick()
    if (!isMounted) return
    if (!initChart && hasPermission('dashboard:statistics') && (trendChartRef.value || responseTimeChartRef.value)) {
        await ensureEcharts()
        if (!isMounted) return
    }
    initTrendChart()
    initResponseTimeChart()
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
    const element = trendChartRef.value || responseTimeChartRef.value || root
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
    const theme = chartTheme()
    const compare = selectedSeries.value === 'all'
    const showPoints = statisticsTrendDays.value.length <= 12
    trendChart.setOption({
        tooltip: { trigger: 'axis', axisPointer: { lineStyle: { color: theme.muted, type: 'solid' } }, ...chartTooltip(theme) },
        legend: { show: compare, top: 0, itemWidth: 16, itemHeight: 8, itemGap: 16, textStyle: { color: theme.text, fontSize: 12 } },
        grid: { top: compare ? 42 : 26, left: 0, right: 4, bottom: 0, ...gridWithAxisLabelBounds },
        xAxis: {
            type: 'category',
            boundaryGap: showPoints,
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
        series: displayedSeries.value.map((item) => ({
            name: item.name,
            type: 'line' as const,
            color: theme[item.tone],
            showSymbol: showPoints,
            symbolSize: 6,
            lineStyle: { width: 2 },
            label: { show: showPoints && !compare, color: theme.text, fontSize: 11, formatter: formatChartCount },
            labelLayout: { hideOverlap: true, moveOverlap: 'shiftX' as const },
            areaStyle: { opacity: compare ? 0 : 0.055 },
            emphasis: { focus: 'series' as const },
            data: item.data,
        })),
    }, { notMerge: true })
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
                barMaxWidth: 24,
                itemStyle: { color: theme.primary, borderRadius: [4, 4, 0, 0] },
                label: { show: true, position: 'top', color: theme.text, fontSize: 11, fontWeight: 600, formatter: formatChartCount },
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

watch(selectedSeries, () => {
    if (isMounted) initTrendChart()
}, { flush: 'post' })
</script>

<style scoped lang="scss">
.dashboard-page {
    color: var(--el-text-color-primary);
}

.dashboard-layout .shortcut-card {
    background: linear-gradient(110deg, var(--el-bg-color) 55%, color-mix(in srgb, var(--dashboard-accent) 6%, var(--el-bg-color)));
}

.welcome-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--xl-space-2) var(--xl-space-4);
    padding: var(--xl-space-4);
}

.welcome-heading,
.welcome-title,
.login-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--xl-space-1) var(--xl-space-4);
}

.welcome-title {
    color: var(--el-text-color-regular);
    font-size: var(--xl-font-md);
    line-height: 1.5;
    overflow-wrap: anywhere;

    h1 {
        margin: 0;
        color: var(--el-text-color-primary);
        font-size: 20px;
        line-height: 1.4;
        font-weight: 650;
    }
}

.welcome-details {
    display: contents;
}

.welcome-details .welcome-clock {
    grid-column: 2;
    grid-row: 1 / 3;
}

.login-meta {
    grid-column: 1;
    font-size: var(--xl-font-sm);
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;

    strong {
        margin-inline-start: var(--xl-space-2);
        color: var(--el-text-color-regular);
        font-variant-numeric: tabular-nums;
        font-weight: 500;
    }
}

.welcome-state {
    grid-column: 1 / -1;
}

.welcome-toggle {
    display: flex;
    align-items: center;
    gap: var(--xl-space-1);
    padding: 0;
    min-height: 36px;
    border: 0;
    background: none;
    color: var(--dashboard-accent);
    font: inherit;
    font-size: var(--xl-font-sm);
    cursor: pointer;

    &[aria-expanded='true'] svg {
        transform: rotate(180deg);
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
    align-items: start;
    gap: var(--xl-space-4);
}

.workspace-board > .personal-panel:only-child {
    grid-column: 1 / -1;
}

.overview-heading,
.trend-heading,
.trend-selection,
.diagnostics-heading {
    display: flex;
    flex-wrap: wrap;
    gap: var(--xl-space-2) var(--xl-space-4);
    justify-content: space-between;
    align-items: center;
}

.overview-heading {
    margin-bottom: var(--xl-space-4);
}

.trend-heading {
    margin-inline: var(--xl-space-4);
    padding-top: var(--xl-space-4);
}

.overview-metrics + .trend-heading {
    border-top: 1px solid var(--el-border-color-lighter);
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
    padding: var(--xl-space-4);
}

.series-tabs,
.trend-single {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
    gap: var(--xl-space-1);
    min-width: 0;
    font-size: var(--xl-font-sm);
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-regular);

    .series-errors {
        --series-color: var(--dashboard-chart-errors);
    }

    .series-logins {
        --series-color: var(--dashboard-chart-logins);
    }
}

.series-tabs {
    padding: var(--xl-space-1);
    border-radius: var(--xl-radius-md);
    background-color: var(--el-fill-color-light);

    button {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        justify-content: center;
        gap: 0 var(--xl-space-2);
        min-height: 32px;
        padding: var(--xl-space-1) var(--xl-space-3);
        border: 0;
        border-radius: var(--xl-radius-sm);
        color: inherit;
        background: transparent;
        font: inherit;
        cursor: pointer;
        line-height: 1.4;
        overflow-wrap: anywhere;

        &:hover {
            color: var(--series-color, var(--dashboard-accent));
        }

        &[aria-pressed='true'] {
            background: var(--el-bg-color);
            color: var(--series-color, var(--dashboard-accent));
            box-shadow: var(--el-box-shadow-lighter);
            font-weight: 600;
        }

        &:focus-visible {
            outline: 2px solid var(--dashboard-accent);
        }
    }
}

.trend-single {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--xl-space-4);
    padding-block: var(--xl-space-2);
    text-align: center;

    > span {
        grid-column: 1 / -1;
    }

    strong {
        display: block;
        margin-top: var(--xl-space-2);
        font-size: 22px;
        color: var(--series-color, var(--dashboard-accent));
        overflow-wrap: anywhere;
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

.custom-range {
    display: flex;
    justify-content: flex-end;
    gap: var(--xl-space-2);
    width: 100%;

    :deep(.el-date-editor) {
        flex: 0 1 300px;
        min-width: 0;
    }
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

.trend-skeleton,
.diagnostics-skeleton {
    padding-block: var(--xl-space-4);
}

.dashboard-chart {
    width: 100%;
    height: 160px;

    &--trend {
        height: clamp(195px, 21cqi, 270px);
        margin-top: var(--xl-space-3);
    }
}

.personal-panel__item {
    box-sizing: border-box;
    padding: var(--xl-space-4);

    & + & {
        border-top: 1px solid var(--el-border-color-lighter);
    }
}

.personal-panel__item--todos {
    max-block-size: 230px;
}

.personal-panel__item--activity {
    max-block-size: 300px;
}

.shortcut-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--xl-space-1) var(--xl-space-4);
    padding: var(--xl-space-2) var(--xl-space-4);
    border-top: 1px solid var(--el-border-color-lighter);
}

.shortcut-btn {
    display: flex;
    align-items: center;
    gap: var(--xl-space-1);
    min-width: 0;
    min-height: 36px;
    margin: 0;
    padding: var(--xl-space-1) var(--xl-space-2);
    border: 0;
    border-radius: var(--xl-radius-md);
    color: var(--el-text-color-regular);
    background: transparent;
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

.overview-trend[aria-busy='true'],
.diagnostics[aria-busy='true'] .diagnostics-grid {
    opacity: 0.55;
}

.diagnostics-heading {
    justify-content: start;
    margin-bottom: var(--xl-space-4);
}

.diagnostics-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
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

.diagnostics-panel {
    display: flex;
    flex-direction: column;

    .dashboard-chart--latency {
        flex: 1 0 auto;
        min-height: 150px;
        max-height: 310px;
    }
}

.diagnostics-caption {
    padding: 0 var(--xl-space-4) var(--xl-space-4);
    margin: 0;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    line-height: 1.5;
}

.diagnostics-caption strong,
.http-failures strong {
    margin-inline-start: var(--xl-space-1);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--el-text-color-primary);
}

.latency-share strong {
    color: var(--dashboard-accent);
}

.error-codes-total span {
    display: inline-block;
    margin-inline-start: var(--xl-space-2);
}

.error-codes-legend {
    flex: 1;
    display: grid;
    align-content: center;
    padding: var(--xl-space-2) var(--xl-space-4);
    font-variant-numeric: tabular-nums;

    button {
        display: grid;
        grid-template-columns: 4ch minmax(0, 1fr) minmax(7ch, max-content) 6ch;
        align-items: center;
        gap: var(--xl-space-3);
        min-height: 36px;
        padding-inline: var(--xl-space-1);
        border: 0;
        border-radius: var(--xl-radius-sm);
        background: transparent;
        color: var(--el-text-color-regular);
        font: inherit;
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
        }
    }
}

.http-status {
    font-weight: 600;
}

.http-bar {
    height: 8px;
    background: var(--el-fill-color);
    border-radius: 4px;
    overflow: hidden;
}

.http-bar__fill {
    display: block;
    height: 100%;
    background: var(--dashboard-accent);
    border-radius: inherit;

    &.is-server {
        background: var(--dashboard-chart-errors);
    }
}

.error-codes-legend__count,
.error-codes-legend__share {
    text-align: end;
}

.error-codes-legend__share {
    color: var(--el-text-color-secondary);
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
    .workspace-board:has(.dashboard-chart--trend) {
        align-items: stretch;

        .workspace-overview,
        .overview-trend {
            display: flex;
            flex-direction: column;
        }

        .overview-trend,
        .dashboard-chart--trend {
            flex: 1 0 auto;
        }

        .personal-panel {
            display: grid;
            grid-template-rows: auto 2fr 3fr;
        }

        .personal-panel__item {
            max-block-size: none;
        }

        .personal-panel__item--todos :deep(.todo-card__empty) {
            flex: 1;
            justify-content: center;
        }
    }

    .personal-panel:only-child {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));

        .dashboard-panel__header {
            grid-column: 1 / -1;
        }

        .personal-panel__item--activity {
            border-top: 0;
            border-inline-start: 1px solid var(--el-border-color-lighter);
        }
    }
}

@container dashboard (max-width: 890px) {
    .workspace-board {
        grid-template-columns: minmax(0, 1fr);
    }
}

@container dashboard (width < 680px) {
    .welcome-content {
        display: block;
        padding-block: var(--xl-space-2);
    }

    .welcome-heading {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .welcome-title {
        display: block;
        overflow: hidden;

        h1 {
            font-size: var(--xl-font-xl);
        }

        > span {
            display: block;
            font-size: var(--xl-font-sm);
            text-overflow: ellipsis;
            overflow: hidden;
            white-space: nowrap;
        }
    }

    .is-expanded .welcome-title > span {
        white-space: normal;
    }

    .welcome-details {
        display: grid;
        gap: var(--xl-space-3);
        padding-block: var(--xl-space-3);

        .welcome-clock {
            grid-column: 1;
            grid-row: auto;
        }
    }

    .shortcut-grid {
        gap: var(--xl-space-1);
        justify-content: space-between;
        padding-block: var(--xl-space-1);
    }

    .shortcut-btn {
        padding-inline: 0;
    }

    .is-expanded .shortcut-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--xl-space-1) var(--xl-space-2);
    }

    .trend-selection {
        row-gap: var(--xl-space-1);
    }

    .series-tabs {
        flex: 1 0 100%;
        box-sizing: border-box;
        grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 0.95fr);

        button {
            flex-direction: column;
            min-height: 40px;
            min-width: 0;
            padding-inline: 0;
        }
    }

    .chart-toolbar :deep(.el-button) {
        min-height: 36px;
        padding-inline: var(--xl-space-3);
    }

    .chart-toolbar :deep(.el-button.is-circle) {
        width: 36px;
        padding: 0;
    }

    .custom-range :deep(.el-date-editor) {
        width: 100%;
        height: 36px;
    }

    .error-codes-total span {
        margin-inline-start: 0;
        display: block;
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
        padding-inline: var(--xl-space-3);
    }

    .trend-heading {
        margin-inline: var(--xl-space-3);
    }

    .storage-bytype-row {
        grid-template-columns: minmax(52px, 1fr) minmax(22px, max-content) minmax(32px, 2fr) minmax(50px, max-content);
        gap: 6px;
    }
}

:global(.dashboard-calendar .el-date-picker) {
    max-width: calc(100vw - 12px);
}

:global(.dashboard-calendar .el-date-picker .el-picker-panel__content) {
    width: auto;
}
</style>
