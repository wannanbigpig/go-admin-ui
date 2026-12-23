<template>
    <div class="export-records-panel">
        <!-- 顶部 4 维指标看板 -->
        <div class="export-metrics-grid xl-m-bottom-16">
            <button
                v-for="card in exportMetricCards"
                :key="card.key"
                class="export-metric-card"
                :class="[`is-${card.tone}`, { 'is-active': activeFilterKey === card.key }]"
                type="button"
                :aria-pressed="activeFilterKey === card.key"
                @click="toggleExportFilter(card.key)"
            >
                <div class="export-metric-card__icon">
                    <el-icon :size="20"><component :is="card.icon" /></el-icon>
                </div>
                <div class="export-metric-card__content">
                    <span class="export-metric-card__label">{{ card.label }}</span>
                    <div class="export-metric-card__value-wrap">
                        <strong class="export-metric-card__value">{{ card.value }}</strong>
                        <span class="export-metric-card__unit">{{ t('system.task.exportItemUnit', Number(card.value) || 0) }}</span>
                    </div>
                </div>
                <div v-if="activeFilterKey === card.key" class="export-metric-card__badge">
                    {{ t('system.task.filtering') }}
                </div>
            </button>
        </div>

        <div class="export-status-filters xl-m-bottom-16">
            <el-button v-for="item in secondaryStatusFilters" :key="item.key" size="small" :type="activeFilterKey === item.key ? 'primary' : 'default'" :aria-pressed="activeFilterKey === item.key" @click="toggleExportFilter(item.key)">
                {{ getExportStatusLabel(item.key) }} · {{ item.count ?? '-' }}
            </el-button>
        </div>

        <!-- 标准化 ProTable 数据表格与内建搜索 -->
        <xl-pro-table
            :search-model="searchModel"
            :table-title="exportTableTitle"
            :search-schema="searchSchema"
            :loading="exportLoading"
            :data="exportList"
            :pagination="exportPagination"
            :search-max-show="3"
            row-key="public_id"
            @update:search-model="Object.assign(searchModel, $event)"
            @search="onSearch"
            @reset="onReset"
            @sort-change="onSortChange"
        >
            <template #td="{ item, row, val }">
                <!-- 导出任务名称与标识 -->
                <div v-if="item.prop === 'export_name'" class="export-name-cell">
                    <span class="export-name-text" :title="getExportCellValue('export_name', row)">
                        {{ getExportCellValue('export_name', row) }}
                    </span>
                    <span class="export-id-tag" :title="row.public_id">#{{ row.public_id.slice(0, 8) }}</span>
                </div>

                <!-- 导出状态与进度（精致双行排版：上层状态Tag+百分比，下层5px微型圆角进度条） -->
                <div v-else-if="item.prop === 'status_progress'" class="export-status-progress-cell">
                    <div class="cell-status-row">
                        <el-tag size="small" :type="getExportStatusTagType(row.status)">
                            <el-icon v-if="isActiveExportRecordStatus(row.status)" class="is-loading"><Loading /></el-icon>
                            <el-icon v-else-if="row.status === RunState.success"><CircleCheck /></el-icon>
                            <el-icon v-else-if="isFailedRun(row.status)"><CircleClose /></el-icon>
                            <span>{{ getExportStatusLabel(row.status) }}</span>
                        </el-tag>
                        <span class="cell-progress-num" :class="`is-${enumKey(RunState, row.status)}`"> {{ getExportRecordProgress(row) || 0 }}% </span>
                    </div>
                    <div class="cell-progress-bar-wrap">
                        <el-progress
                            :percentage="getExportRecordProgress(row) || 0"
                            :status="getExportProgressStatus(row.status)"
                            :stroke-width="5"
                            :show-text="false"
                            :striped="row.status === RunState.running"
                            :striped-flow="row.status === RunState.running"
                        />
                    </div>
                    <el-text v-if="isDispatchUnconfirmed(row)" type="warning" size="small">{{ t('system.task.exportDispatchUnconfirmed') }}</el-text>
                </div>

                <!-- 数据总数 -->
                <div v-else-if="item.prop === 'export_count'" class="export-count-col">
                    <strong class="export-count-total">{{ getExportCount(row) }}</strong>
                    <span v-if="isExportRecordActive(row)" class="export-count-sub">
                        {{ t('system.task.processedCount', { count: getProcessedCount(row) }) }}
                    </span>
                </div>

                <!-- 结果文件 -->
                <div v-else-if="item.prop === 'file_name'" class="export-file-cell">
                    <template v-if="row.file_name">
                        <div class="export-file-info">
                            <el-tag size="small" effect="plain" class="export-format-tag">
                                {{ row.format === Format.csv ? 'CSV' : 'FILE' }}
                            </el-tag>
                            <span class="export-file-name" :title="row.file_name">{{ row.file_name }}</span>
                        </div>
                        <div v-if="isExportRecordExpired(row)" class="export-file-meta">
                            <el-tag size="small" type="danger" effect="light">{{ t('system.task.fileExpired') }}</el-tag>
                        </div>
                    </template>
                    <div v-else class="export-file-empty">
                        <span class="empty-hint">{{ row.status === RunState.success ? t('system.task.filePending') : '-' }}</span>
                    </div>
                </div>

                <span v-else-if="item.prop === 'file_size'">{{ row.file_name ? formatFileSize(row.file_size) : '-' }}</span>

                <!-- 默认回退 -->
                <span v-else>{{ getExportCellValue(item.prop, row, val) }}</span>
            </template>

            <!-- 操作列（标准链接按钮） -->
            <template #operation>
                <!-- @vue-generic {ExportRecord} -->
                <xl-action-column :width="170" :buttons="(scope) => exportActionButtons(scope.row)" />
            </template>
        </xl-pro-table>

        <el-drawer v-model="showExportDetailDrawer" :title="t('system.task.exportDetailTitle')" size="var(--xl-drawer-md)" destroy-on-close class="export-detail-drawer xl-detail-drawer">
            <template v-if="currentExportRecord">
                <DetailHero :title="getExportCellValue('export_name', currentExportRecord)" :subtitle="getExportProgressDescription(currentExportRecord)">
                    <template #icon>
                        <el-icon><Document /></el-icon>
                    </template>
                    <template #status>
                        <el-tag :type="getExportStatusTagType(currentExportRecord.status)">{{ getExportStatusLabel(currentExportRecord.status) }}</el-tag>
                    </template>
                </DetailHero>
                <div class="export-detail-progress">
                    <div class="export-progress-label">
                        <span>{{ t('system.task.exportProgress') }}</span>
                        <strong>{{ getExportRecordProgress(currentExportRecord) || 0 }}%</strong>
                    </div>
                    <el-progress :percentage="getExportRecordProgress(currentExportRecord) || 0" :status="getExportProgressStatus(currentExportRecord.status)" :stroke-width="5" :show-text="false" />
                </div>
                <DetailMetrics
                    :items="[
                        { label: t('system.task.exportCount'), value: getExportCount(currentExportRecord) },
                        { label: t('system.task.exportProcessedCount'), value: getProcessedCount(currentExportRecord) },
                        { label: t('system.file.size'), value: formatFileSize(currentExportRecord.file_size) },
                    ]"
                />
                <el-alert v-if="isFailedRun(currentExportRecord.status)" class="drawer-state-note" type="error" :closable="false" show-icon :title="t('system.task.exportFailedHint')" />
                <el-alert
                    v-else-if="isDispatchUnconfirmed(currentExportRecord)"
                    class="drawer-state-note"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="t('system.task.exportDispatchUnconfirmed')"
                    :description="t('system.task.exportDispatchUnconfirmedHint')"
                />
                <DetailGrid variant="plain" :columns="1" :title="t('system.task.baseInfo')" class="drawer-section">
                    <DetailItem :label="t('system.task.exportPublicId')"><CodeValue :value="currentExportRecord.public_id" :label="t('system.task.exportPublicId')" /></DetailItem>
                    <DetailItem :label="t('system.task.exportScene')">{{ getExportCellValue('scene', currentExportRecord) }}</DetailItem>
                    <DetailItem :label="t('common.labels.createdAt')">{{ currentExportRecord.created_at || '-' }}</DetailItem>
                    <DetailItem :label="t('system.task.finishedAt')">{{ currentExportRecord.finished_at || '-' }}</DetailItem>
                </DetailGrid>
                <section class="drawer-section">
                    <h3 class="drawer-section-title">{{ t('system.task.exportFile') }}</h3>
                    <div v-if="currentExportRecord.file_name" class="export-result-file">
                        <el-icon class="export-result-file__icon"><Document /></el-icon>
                        <div class="export-result-file__info">
                            <div class="export-result-file__name">{{ currentExportRecord.file_name }}</div>
                            <p>{{ currentExportRecord.format === Format.csv ? 'CSV' : '-' }} · {{ formatFileSize(currentExportRecord.file_size) }}</p>
                            <p>{{ t('system.task.exportExpiresAt', { time: currentExportRecord.file_expires_at || '-' }) }}</p>
                            <el-tag v-if="isExportRecordExpired(currentExportRecord)" size="small" type="danger">{{ t('system.task.fileExpired') }}</el-tag>
                            <el-tag v-else-if="canDownloadExportRecord(currentExportRecord)" size="small" type="success" effect="plain">{{ t('system.task.fileReady') }}</el-tag>
                            <el-tag v-else size="small" type="info" effect="plain">{{ t('system.task.filePending') }}</el-tag>
                        </div>
                    </div>
                    <el-empty v-else :description="getEmptyFileDescription(currentExportRecord)" :image-size="64" />
                </section>
            </template>
            <template #footer>
                <div class="drawer-footer-actions">
                    <el-button @click="showExportDetailDrawer = false">{{ t('common.actions.close') }}</el-button>
                    <el-button v-if="currentExportRecord && canDownloadExportRecord(currentExportRecord)" type="primary" :icon="Download" @click="handleExportDownload(currentExportRecord)">{{
                        t('system.task.download')
                    }}</el-button>
                </div>
            </template>
        </el-drawer>
    </div>
</template>

<script setup lang="ts">
import { RunState, ExportCategory, ExportStage, Format, enumKey, isFailedRun } from '@/constants/businessEnums'
import DetailHero from '@/components/detailDrawer/DetailHero.vue'
import DetailMetrics from '@/components/detailDrawer/DetailMetrics.vue'
import CodeValue from '@/components/detailDrawer/CodeValue.vue'
import DetailGrid from '@/components/detailGrid/index.vue'
import DetailItem from '@/components/detailGrid/DetailItem.vue'
import { computed, onMounted, onActivated, onDeactivated, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Download, Document, CircleCheck, CircleClose, Loading, Warning } from '@element-plus/icons-vue'
import type { TagProps } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useNotificationStore } from '@/stores/notification'
import xlProTable from '@/components/proTable/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import type { ActionButtonConfig } from '@/components/actionButtons/index.vue'
import { emptyListPage, useListPage } from '@/composables/useListPage'
import { useIntervalPolling } from '@/composables/useIntervalPolling'
import {
    applyExportProgressEvent,
    canDownloadExportRecord,
    createExportRecordQuery,
    getExportRecordProgress,
    hasActiveExportRecords,
    isActiveExportRecordStatus,
    isExportRecordExpired,
    resolveExportRecordSort,
} from '@/modules/exportCenter/model'
import { fetchExportRecordDetail, fetchExportRecordListWithSummary } from '@/modules/exportCenter/service'
import { downloadSystemFileBlob } from '@/modules/system/service'
import { formatFileSize } from '@/utils/helper'
import { Logger } from '@/utils/logger'
import type { TableColumn } from '@/types/common'
import type { ProTableSearchSchema } from '@/components/proTable/types'
import type { ExportRecord, ExportRecordStatus, ExportScene, ExportSummary } from '@/types/exportCenter'

const props = defineProps<{ active: boolean }>()
let hasActivated = false

const { t } = useI18n()
const authStore = useAuthStore()
const notificationStore = useNotificationStore()

const exportStatusOptions = computed(() => [
    { value: RunState.pending, label: t('system.task.exportStatusOptions.pending') },
    { value: RunState.running, label: t('system.task.exportStatusOptions.running') },
    { value: RunState.retrying, label: t('system.task.exportStatusOptions.retrying') },
    { value: RunState.success, label: t('system.task.exportStatusOptions.success') },
    { value: RunState.failed, label: t('system.task.exportStatusOptions.failed') },
    { value: RunState.timeout, label: t('system.task.options.status.timeout') },
    { value: RunState.interrupted, label: t('system.task.options.status.interrupted') },
    { value: RunState.canceled, label: t('system.task.exportStatusOptions.canceled') },
])

const exportQuery = reactive(createExportRecordQuery())
const searchModel = reactive({
    scene: '' as '' | ExportScene,
    status: '' as '' | ExportRecordStatus,
    public_id: '',
})

const activeFilterKey = ref<'all' | number>('all')
const exportSummary = ref<ExportSummary | null>(null)

const exportMetricCards = computed(() => [
    {
        key: 'all' as const,
        label: t('system.task.allTasks'),
        value: exportSummary.value?.total ?? '-',
        icon: Document,
        tone: 'primary',
    },
    {
        key: RunState.running,
        label: t('system.task.exportStatusOptions.running'),
        value: exportSummary.value?.running ?? '-',
        icon: Loading,
        tone: 'warning',
    },
    {
        key: RunState.success,
        label: t('system.task.exportStatusOptions.success'),
        value: exportSummary.value?.success ?? '-',
        icon: CircleCheck,
        tone: 'success',
    },
    {
        key: RunState.failed,
        label: t('system.task.exportStatusOptions.failed'),
        value: exportSummary.value?.failed ?? '-',
        icon: Warning,
        tone: 'danger',
    },
])

const secondaryStatusFilters = computed(() => [
    { key: RunState.pending, count: exportSummary.value?.pending },
    { key: RunState.retrying, count: exportSummary.value?.retrying },
    { key: RunState.canceled, count: exportSummary.value?.canceled },
    { key: RunState.timeout, count: exportSummary.value?.timeout },
    { key: RunState.interrupted, count: exportSummary.value?.interrupted },
])

const toggleExportFilter = (key: 'all' | ExportRecordStatus) => {
    if (activeFilterKey.value === key) {
        activeFilterKey.value = 'all'
        exportQuery.status = null
        searchModel.status = ''
    } else {
        activeFilterKey.value = key
        if (key === 'all') {
            exportQuery.status = null
            searchModel.status = ''
        } else {
            exportQuery.status = key
            searchModel.status = key
        }
    }
    rawHandleSearch()
}

const getExportStatusTagType = (status?: number): TagProps['type'] => {
    switch (status) {
        case RunState.pending:
            return 'info'
        case RunState.running:
            return 'warning'
        case RunState.retrying:
            return 'warning'
        case RunState.success:
            return 'success'
        case RunState.timeout:
        case RunState.interrupted:
        case RunState.failed:
            return 'danger'
        case RunState.canceled:
            return 'info'
        default:
            return 'info'
    }
}

const showExportDetailDrawer = ref(false)
const currentExportRecord = ref<ExportRecord | null>(null)
let detailRequestVersion = 0
const MAX_REFRESH_FAILURES = 3
const refreshFailures = ref(0)
let lastSuccessfulQuery = ''

// 仅同一筛选和分页的后台刷新可以沿用已知活动项。切换条件后失败仍清空。
const keepActivePage = (): boolean => lastSuccessfulQuery === JSON.stringify(exportQuery) && hasActiveExportRecords(exportList.value)

const refreshExportDetail = async () => {
    if (!showExportDetailDrawer.value || !currentExportRecord.value) return
    const publicID = currentExportRecord.value.public_id
    const requestVersion = ++detailRequestVersion
    try {
        const record = await fetchExportRecordDetail(publicID)
        if (record && requestVersion === detailRequestVersion && showExportDetailDrawer.value && currentExportRecord.value?.public_id === publicID) {
            currentExportRecord.value = record
        }
    } catch (error) {
        if (requestVersion === detailRequestVersion) Logger.error('刷新导出详情失败:', error)
    }
}

const {
    loading: exportLoading,
    items: exportList,
    pagination: exportPagination,
    getList: getExportList,
    handleSearch: rawHandleSearch,
    handleReset: rawHandleReset,
} = useListPage<ExportRecord, typeof exportQuery>({
    query: exportQuery,
    fetcher: async (params) => {
        const session = authStore.sessionVersion
        const result = await fetchExportRecordListWithSummary(params)
        return session === authStore.sessionVersion ? result : emptyListPage<ExportRecord>(params)
    },
    keepPreviousOnError: keepActivePage,
    onSuccess: (result, params) => {
        refreshFailures.value = 0
        lastSuccessfulQuery = JSON.stringify(params)
        exportSummary.value = (result as { summary?: ExportSummary | null }).summary ?? null
        if (!showExportDetailDrawer.value || !currentExportRecord.value) return
        const latest = result.list.find((record) => record.public_id === currentExportRecord.value?.public_id)
        if (latest) {
            detailRequestVersion++
            currentExportRecord.value = latest
        } else {
            // 完成后记录可能离开当前状态筛选，详情仍需取得最终文件信息。
            void refreshExportDetail()
        }
    },
    onError: () => {
        refreshFailures.value++
        if (!keepActivePage()) exportSummary.value = null
    },
})

watch(
    () => authStore.sessionVersion,
    () => {
        exportList.value = []
        exportPagination.total = 0
        exportSummary.value = null
        showExportDetailDrawer.value = false
        currentExportRecord.value = null
    }
)

const onSearch = (model: Partial<typeof searchModel>) => {
    exportQuery.scene = model.scene || null
    exportQuery.public_id = model.public_id || null
    exportQuery.status = model.status || null
    activeFilterKey.value = exportQuery.status || 'all'
    rawHandleSearch()
}

const onReset = async () => {
    const sortBy = exportQuery.sort_by
    const sortOrder = exportQuery.sort_order
    searchModel.scene = ''
    searchModel.public_id = ''
    searchModel.status = ''
    activeFilterKey.value = 'all'
    await rawHandleReset({ refetch: false })
    exportQuery.sort_by = sortBy
    exportQuery.sort_order = sortOrder
    await rawHandleSearch()
}

const onSortChange = ({ prop, order }: { prop: string | null; order: 'ascending' | 'descending' | null }) => {
    const sort = resolveExportRecordSort(prop ?? '', order)
    if (!sort) return
    Object.assign(exportQuery, sort)
    rawHandleSearch()
}

const shouldPollExportList = computed(
    () => props.active && refreshFailures.value < MAX_REFRESH_FAILURES && (hasActiveExportRecords(exportList.value) || (showExportDetailDrawer.value && isActiveExportRecordStatus(currentExportRecord.value?.status)))
)

const exportListPolling = useIntervalPolling(
    async ({ signal }) => {
        if (exportLoading.value) return
        await getExportList()
        if (signal.aborted) return
    },
    {
        interval: 15000,
        when: () => shouldPollExportList.value,
        pauseWhenHidden: true,
    }
)

const getExportStatusLabel = (status?: number) => {
    return exportStatusOptions.value.find((item) => item.value === status)?.label || status || '-'
}

const isDispatchUnconfirmed = (row: ExportRecord) => row.status === RunState.pending && row.dispatch_status === 'failed'

const getEmptyFileDescription = (row: ExportRecord) => {
    if (row.status === RunState.canceled) return t('system.task.exportStatusOptions.canceled')
    if (isDispatchUnconfirmed(row)) return t('system.task.exportDispatchUnconfirmed')
    if (isFailedRun(row.status)) return t('system.task.exportFailedHint')
    return t('system.task.filePending')
}

const getExportProgressStatus = (status?: number) => {
    if (isFailedRun(status)) return 'exception'
    if (status === RunState.success) return 'success'
    if (status === RunState.canceled) return 'warning'
    return undefined
}

const getExportProgressDescription = (row: ExportRecord) => {
    const key = enumKey(ExportStage, row.stage)
    if (key) return t(`system.task.exportStage.${key}`)
    if (row.status === RunState.pending) return '-'
    return ''
}

const getExportCount = (row: ExportRecord) => {
    const count = Number(row.total_count)
    return Number.isFinite(count) && count >= 0 ? Math.round(count).toLocaleString() : '-'
}

const getProcessedCount = (row: ExportRecord) => {
    const count = Number(row.processed_count)
    return Number.isFinite(count) && count >= 0 ? Math.round(count).toLocaleString() : '0'
}

const isExportRecordActive = (row: ExportRecord) => isActiveExportRecordStatus(row.status)

const exportSceneNameMap = computed<Record<string, string>>(() => ({
    [ExportCategory.request_log]: t('system.task.exportSceneFallback.request_log'),
    [ExportCategory.file_list]: t('system.task.exportSceneFallback.file_list'),
}))

const getExportCellValue = (prop: string, row: ExportRecord, value?: unknown): string => {
    switch (prop) {
        case 'export_name':
            return String(exportSceneNameMap.value[row.scene || ''] || row.export_name || row.scene || '-')
        case 'scene':
            return String(exportSceneNameMap.value[row.scene || ''] || row.scene || '-')
        case 'file_name':
            return row.file_name || '-'
        case 'file_size':
            return row.file_name ? formatFileSize(row.file_size) : '-'
        case 'format':
            return row.format === Format.csv ? 'CSV' : '-'
        case 'finished_at':
            return row.finished_at || '-'
        default:
            return String(value ?? '-')
    }
}

const handleExportDownload = async (row: ExportRecord) => {
    try {
        if (!row.file_uuid) return
        await downloadSystemFileBlob(row.file_uuid, row.file_name)
    } catch (error) {
        Logger.error('打开导出文件失败:', error)
    }
}

const handleExportDetail = (row: ExportRecord) => {
    detailRequestVersion++
    currentExportRecord.value = row
    showExportDetailDrawer.value = true
    void refreshExportDetail()
}

const exportActionButtons = (row: ExportRecord): ActionButtonConfig<ExportRecord>[] => [
    {
        permission: null,
        text: t('system.task.detail'),
        showIcon: false,
        click: handleExportDetail,
    },
    {
        permission: null,
        text: isExportRecordExpired(row) ? t('system.task.fileExpired') : t('system.task.download'),
        showIcon: false,
        disabled: !canDownloadExportRecord(row),
        click: handleExportDownload,
    },
]

const searchSchema = computed<ProTableSearchSchema<typeof searchModel>>(() => [
    {
        prop: 'scene',
        label: t('system.task.exportScene'),
        type: 'select',
        placeholder: t('system.task.exportScenePlaceholder'),
        options: Object.values(ExportCategory).map((value) => ({ value, label: exportSceneNameMap.value[value] })),
        span: 6,
    },
    {
        prop: 'status',
        label: t('system.task.exportStatus'),
        type: 'select',
        placeholder: t('system.task.exportStatus'),
        options: [{ label: t('system.task.allTasks'), value: '' }, ...exportStatusOptions.value],
        span: 6,
    },
    {
        prop: 'public_id',
        label: t('system.task.exportPublicId'),
        type: 'input',
        placeholder: t('system.task.exportPublicIdHint'),
        span: 6,
    },
])

const exportTableTitle = computed(
    () =>
        [
            { prop: 'export_name', h_label: t('system.task.exportName'), minWidth: 240, customRow: true },
            { prop: 'status_progress', virtual: true, h_label: t('system.task.exportStatus'), minWidth: 260, customRow: true },
            { prop: 'export_count', virtual: true, h_label: t('system.task.exportCount'), width: 130, align: 'center', customRow: true },
            { prop: 'file_name', h_label: t('system.task.exportFile'), minWidth: 230, customRow: true },
            { prop: 'file_size', h_label: t('system.task.fileSize'), width: 120, align: 'right', sortable: 'custom', customRow: true },
            { prop: 'created_at', h_label: t('common.labels.createdAt'), width: 170, align: 'center', sortable: 'custom', customRow: true },
            { prop: 'finished_at', h_label: t('system.task.finishedAt'), width: 160, align: 'center', sortable: 'custom', customRow: true },
        ] satisfies TableColumn<ExportRecord>[]
)

watch(
    shouldPollExportList,
    (value) => {
        if (value) {
            exportListPolling.resume()
            return
        }
        exportListPolling.pause()
    },
    { immediate: true }
)

watch(
    () => notificationStore.exportFinishedTime,
    (value) => {
        if (value > 0) {
            void getExportList()
        }
    }
)

watch(
    () => notificationStore.exportProgressEvent,
    (event) => {
        if (!event) return
        const record = exportList.value.find((item) => item.public_id === event.public_id) ?? (currentExportRecord.value?.public_id === event.public_id ? currentExportRecord.value : undefined)
        // 推送只含公共编号。重试前的迟到进度和新执行都可能出现，跨尝试或进度回退时重新读库。
        const attemptChanged = record && (isFailedRun(record.status) || record.status === RunState.retrying || (event.progress != null && event.progress < (record.progress ?? 0)))
        const statusChanged = event.status && (!isActiveExportRecordStatus(event.status) || event.status === RunState.retrying || (record && event.status !== record.status))
        if (statusChanged || attemptChanged) {
            void getExportList()
            return
        }
        exportList.value = applyExportProgressEvent(exportList.value, event)
        if (currentExportRecord.value && currentExportRecord.value.public_id === event.public_id) {
            currentExportRecord.value = applyExportProgressEvent([currentExportRecord.value], event)[0]
        }
    }
)

onMounted(async () => {
    await getExportList()
})

onActivated(() => {
    if (!hasActivated) {
        hasActivated = true
        return
    }
    void getExportList()
    if (shouldPollExportList.value) exportListPolling.resume()
})

onDeactivated(() => {
    exportListPolling.pause()
})

watch(showExportDetailDrawer, (visible) => {
    if (!visible) detailRequestVersion++
})
onBeforeUnmount(() => {
    detailRequestVersion++
})
</script>

<style scoped lang="scss">
.export-records-panel {
    width: 100%;
}

.export-status-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .el-button {
        margin: 0;
    }
}

.export-count-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
}

.export-count-sub {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    line-height: 1.4;
}

/* 顶部 4 维指标看板 */
.export-metrics-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
}

.export-metric-card {
    width: 100%;
    font: inherit;
    color: inherit;
    text-align: left;
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 20px;
    background: var(--el-bg-color-overlay);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--xl-radius-md, 8px);
    cursor: pointer;
    user-select: none;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

    &:hover {
        border-color: var(--el-border-color);
        transform: translateY(-1px);
        box-shadow: 0 4px 12px var(--xl-shadow-color, rgba(0, 0, 0, 0.05));
    }

    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 3px;
    }

    &.is-active {
        border-color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);
        box-shadow: 0 0 0 1px var(--el-color-primary);

        &.is-warning {
            border-color: var(--el-color-warning);
            background: var(--el-color-warning-light-9);
            box-shadow: 0 0 0 1px var(--el-color-warning);
        }
        &.is-danger {
            border-color: var(--el-color-danger);
            background: var(--el-color-danger-light-9);
            box-shadow: 0 0 0 1px var(--el-color-danger);
        }
        &.is-success {
            border-color: var(--el-color-success);
            background: var(--el-color-success-light-9);
            box-shadow: 0 0 0 1px var(--el-color-success);
        }
    }
}

.export-metric-card__icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 8px;
    flex-shrink: 0;

    .is-primary & {
        background: var(--el-color-primary-light-8);
        color: var(--el-color-primary);
    }
    .is-warning & {
        background: var(--el-color-warning-light-8);
        color: var(--el-color-warning);
    }
    .is-danger & {
        background: var(--el-color-danger-light-8);
        color: var(--el-color-danger);
    }
    .is-success & {
        background: var(--el-color-success-light-8);
        color: var(--el-color-success);
    }
}

.export-metric-card__content {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
}

.export-metric-card__label {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    white-space: nowrap;
}

.export-metric-card__value-wrap {
    display: flex;
    align-items: baseline;
    gap: 4px;
}

.export-metric-card__value {
    font-size: 22px;
    font-weight: 700;
    line-height: 1.2;
    color: var(--el-text-color-primary);
    font-variant-numeric: tabular-nums;
}

.export-metric-card__unit {
    font-size: 12px;
    color: var(--el-text-color-placeholder);
}

.export-metric-card__badge {
    position: absolute;
    top: 8px;
    right: 10px;
    padding: 1px 6px;
    border-radius: 10px;
    font-size: 11px;
    font-weight: 500;
    background: var(--el-color-primary);
    color: #fff;
}

/* 导出任务名称单元格 */
.export-name-cell {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;

    .export-name-text {
        font-weight: 600;
        color: var(--el-text-color-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .export-id-tag {
        font-family: monospace;
        font-size: 11px;
        color: var(--el-text-color-placeholder);
        background: var(--el-fill-color-light);
        padding: 1px 5px;
        border-radius: 4px;
        flex-shrink: 0;
    }
}

/* 导出状态与精致微型进度条单元格 */
.export-status-progress-cell {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    max-width: 180px;

    .cell-status-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }

    .cell-progress-num {
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--el-text-color-secondary);

        &.is-running {
            color: var(--el-color-primary);
        }
        &.is-success {
            color: var(--el-color-success);
        }
        &.is-failed,
        &.is-timeout,
        &.is-interrupted {
            color: var(--el-color-danger);
        }
    }

    .cell-progress-bar-wrap {
        width: 100%;

        :deep(.el-progress-bar__outer) {
            background-color: var(--el-fill-color);
            border-radius: 999px;
            overflow: hidden;
        }

        :deep(.el-progress-bar__inner) {
            border-radius: 999px;
            transition: width 0.3s ease;
        }
    }
}

/* 结果文件单元格 */
.export-file-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.export-file-info {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;

    .export-format-tag {
        font-weight: 600;
        font-size: 10px;
        padding: 0 4px;
        height: 18px;
        line-height: 16px;
        flex-shrink: 0;
    }

    .export-file-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 13px;
        color: var(--el-text-color-primary);
    }
}

.export-file-meta {
    display: flex;
    align-items: center;
}

.export-file-empty {
    color: var(--el-text-color-placeholder);
    font-size: 13px;
}

.export-detail-expired {
    color: var(--el-color-warning);
}

.export-detail-progress {
    margin-top: 24px;
}
.export-progress-label {
    display: flex;
    justify-content: space-between;
    margin-bottom: 10px;
    color: var(--el-text-color-secondary);
    font-size: 12px;
    strong {
        color: var(--el-text-color-primary);
    }
}
.export-result-file {
    display: flex;
    gap: 14px;
    padding: 16px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
}
.export-result-file__icon {
    flex-shrink: 0;
    font-size: 30px;
    color: var(--el-color-primary);
}
.export-result-file__info {
    min-width: 0;
    p {
        color: var(--el-text-color-secondary);
        font-size: 12px;
        margin: 8px 0;
    }
}
.export-result-file__name {
    font-size: 14px;
    font-weight: 500;
    overflow-wrap: anywhere;
}

@media (max-width: 960px) {
    .export-metrics-grid {
        grid-template-columns: repeat(2, 1fr);
    }
}

@media (max-width: 600px) {
    .export-metrics-grid {
        grid-template-columns: 1fr;
    }
}
</style>
