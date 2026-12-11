<template>
    <div>
        <div class="xl-container xl-m-bottom-16">
            <el-form ref="runQueryFormRef" class="xl-search-form" :model="runQuery" @submit.prevent="handleRunSearch" @keydown.enter.prevent="handleRunSearch">
                <el-row id="runSearchForm" :gutter="20">
                    <el-col :span="5">
                        <el-form-item :label="t('system.task.code')" prop="task_code">
                            <el-input v-model.trim="runQuery.task_code" :placeholder="t('system.task.codePlaceholder')" clearable />
                        </el-form-item>
                    </el-col>
                    <el-col :span="3">
                        <el-form-item :label="t('system.task.kind')" prop="kind">
                            <el-select v-model="runQuery.kind" clearable>
                                <el-option v-for="item in taskKindOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="3">
                        <el-form-item :label="t('common.labels.status')" prop="status">
                            <el-select v-model="runQuery.status" clearable>
                                <el-option v-for="item in taskRunStatusOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="3">
                        <el-form-item :label="t('system.task.source')" prop="source">
                            <el-select v-model="runQuery.source" clearable>
                                <el-option v-for="item in taskSourceOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="4">
                        <el-form-item :label="t('system.task.sourceId')" prop="source_id">
                            <el-input v-model.trim="runQuery.source_id" :placeholder="t('system.task.sourceIdPlaceholder')" clearable />
                        </el-form-item>
                    </el-col>
                    <el-col :span="4">
                        <el-form-item :label="t('system.task.detailRecordMode')" prop="detail_record_mode">
                            <el-select v-model="runQuery.detail_record_mode" clearable>
                                <el-option v-for="item in detailRecordModeOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="8">
                        <el-form-item :label="t('system.task.timeRange')" prop="runDateRange">
                            <xl-date-range-picker v-model="runDateRange" @update:model-value="clearDetailDateRange" />
                        </el-form-item>
                    </el-col>
                    <xl-collapsible-search-btn :loading="runLoading" :maxShow="4" @search="handleRunSearch" @reset="handleRunReset" :modelRef="runQueryFormRef" nodeName="#runSearchForm > .el-col" />
                </el-row>
            </el-form>
        </div>

        <div class="xl-container">
            <el-alert class="xl-m-bottom-10" :title="t('system.task.detailSamplingTip')" type="info" show-icon />
            <xl-table-list :loading="runLoading" :data="runList" :tableTitle="runTableTitle" :pagination="runPagination" @sort-change="handleRunSortChange">
                <template #td="{ item, val }">
                    <span v-if="item.prop === 'detail_record_mode' && val === DetailMode.undecided">{{ t('system.task.detailUndecided') }}</span>
                    <template v-else-if="item.tag">
                        <el-tag v-if="val !== undefined && val !== null && val !== '' && val !== '-' && item.tag[val as string | number]" :type="item.tag[val as string | number]?.type || 'info'">
                            {{ item.tag[val as string | number]?.text || val }}
                        </el-tag>
                    </template>
                    <span v-else>{{ val }}</span>
                </template>
                <template #operation>
                    <el-table-column width="210" :label="t('common.labels.operation')" align="center" fixed="right">
                        <template #default="scope">
                            <xl-action-buttons :buttons="runActionButtons" :scope="scope" :maxVisibleButtons="3" />
                        </template>
                    </el-table-column>
                </template>
            </xl-table-list>
        </div>

        <el-drawer v-model="showRunDetailDrawer" class="xl-detail-drawer" :title="t('system.task.runDetailTitle')" size="var(--xl-drawer-lg)" destroy-on-close>
            <template v-if="currentRunDetail">
                <DetailHero :title="currentRunDetail.task_code" :subtitle="`#${currentRunDetail.id} · ${formatTaskRunOperator(currentRunDetail)}`">
                    <template #icon>
                        <el-icon><Timer /></el-icon>
                    </template>
                    <template #status>
                        <el-tag :type="taskRunStatusTagMap[currentRunDetail.status]?.type || 'info'">{{ taskRunStatusTagMap[currentRunDetail.status]?.text || currentRunDetail.status }}</el-tag>
                        <el-tag effect="plain" :type="taskKindTagMap[currentRunDetail.kind]?.type || 'info'">{{ taskKindTagMap[currentRunDetail.kind]?.text || currentRunDetail.kind }}</el-tag>
                    </template>
                </DetailHero>
                <DetailMetrics
                    :items="[
                        { label: t('system.task.durationMs'), value: currentRunDetail.duration_ms ?? '-' },
                        { label: t('system.task.retryCount'), value: currentRunDetail.retry_count ?? 0 },
                        { label: t('system.task.queue'), value: currentRunDetail.queue || '-' },
                    ]"
                />
                <el-alert
                    v-if="currentRunDetail.record_incident"
                    class="drawer-state-note"
                    type="warning"
                    :closable="false"
                    show-icon
                    :title="t('system.task.incidents.finishPending')"
                    :description="formatCronIncidentReason(currentRunDetail.record_incident, t)"
                />
                <el-alert v-if="currentRunDetail.error_message" class="drawer-state-note" type="error" :closable="false" show-icon :title="t('system.task.errorInfo')" :description="currentRunDetail.error_message" />
                <section class="drawer-section">
                    <h3 class="drawer-section-title">{{ t('system.task.executionInfo') }}</h3>
                    <el-timeline class="run-timeline">
                        <el-timeline-item :timestamp="currentRunDetail.started_at || '-'" placement="top" :type="currentRunDetail.started_at ? 'primary' : 'info'">{{ t('system.task.startedAt') }}</el-timeline-item>
                        <el-timeline-item v-if="currentRunDetail.cancel_requested_at" :timestamp="currentRunDetail.cancel_requested_at" placement="top" type="warning">
                            {{ t('system.task.eventLabels.cancel_request') }}
                        </el-timeline-item>
                        <el-timeline-item
                            :timestamp="currentRunDetail.finished_at || '-'"
                            placement="top"
                            :type="isFailedRun(currentRunDetail.status) ? 'danger' : currentRunDetail.status === RunState.success ? 'success' : 'info'"
                            >{{ t('system.task.finishedAt') }}</el-timeline-item
                        >
                    </el-timeline>
                </section>
                <DetailGrid variant="plain" :title="t('system.task.triggerInfo')" class="drawer-section">
                    <DetailItem :label="t('system.task.source')">{{ taskSourceTagMap[currentRunDetail.source]?.text || currentRunDetail.source }}</DetailItem>
                    <DetailItem :label="t('system.task.operator')">{{ formatTaskRunOperator(currentRunDetail) }}</DetailItem>
                    <DetailItem :label="t('system.task.sourceId')" :span="2"><CodeValue :value="currentRunDetail.source_id" :label="t('system.task.sourceId')" /></DetailItem>
                    <DetailItem :label="t('system.task.detailRecordMode')" :span="2">{{
                        currentRunDetail.detail_record_mode === DetailMode.undecided ? t('system.task.detailUndecided') : detailRecordModeTagMap[currentRunDetail.detail_record_mode ?? '']?.text || '-'
                    }}</DetailItem>
                    <DetailItem :label="t('system.task.maxRetry')">{{ currentRunDetail.max_retry ?? '-' }}</DetailItem>
                    <DetailItem :label="t('system.task.retryRootRunId')">{{ currentRunDetail.retry_root_run_id || '-' }}</DetailItem>
                    <DetailItem :label="t('system.task.canRetry')" :span="2">
                        <el-tag size="small" :type="currentRunDetail.can_retry ? 'success' : 'info'" effect="light">
                            {{ currentRunDetail.can_retry ? t('common.yes') : t('common.no') }}
                        </el-tag>
                        <span v-if="!currentRunDetail.can_retry && currentRunDetail.retry_block_reason" class="retry-reason">（{{ currentRunDetail.retry_block_reason }}）</span>
                    </DetailItem>
                </DetailGrid>
                <el-collapse class="drawer-disclosures">
                    <el-collapse-item name="retry" :title="t('system.task.retryInfo')">
                        <DetailGrid variant="plain">
                            <DetailItem :label="t('system.task.attempt')">{{ currentRunDetail.attempt ?? '-' }}</DetailItem>
                            <DetailItem :label="t('system.task.retryCount')">{{ currentRunDetail.retry_count ?? 0 }}</DetailItem>
                            <DetailItem :label="t('system.task.latestRetryRunId')">{{ currentRunDetail.latest_retry_run_id || '-' }}</DetailItem>
                            <DetailItem :label="t('system.task.latestRetryStatus')">
                                <el-tag v-if="currentRunDetail.latest_retry_status" size="small" :type="taskRunStatusTagMap[currentRunDetail.latest_retry_status]?.type || 'info'" effect="light">
                                    {{ taskRunStatusTagMap[currentRunDetail.latest_retry_status]?.text || currentRunDetail.latest_retry_status }}
                                </el-tag>
                                <span v-else>-</span>
                            </DetailItem>
                            <DetailItem :label="t('system.task.retryOfRunId')">{{ currentRunDetail.retry_of_run_id || '-' }}</DetailItem>

                            <DetailItem :label="t('system.task.retrySeq')" :span="2">{{ currentRunDetail.retry_seq ?? '-' }}</DetailItem>
                        </DetailGrid>
                    </el-collapse-item>
                    <el-collapse-item name="payload" :title="t('system.task.payload')">
                        <pre class="drawer-code">{{ formatPayload(currentRunDetail.payload) }}</pre>
                    </el-collapse-item>
                    <el-collapse-item name="events" :title="t('system.task.events')">
                        <el-skeleton v-if="runEventsLoading" animated :rows="4" />
                        <el-empty v-else-if="runEvents.length === 0" :description="t('system.task.noEvents')" :image-size="64" />
                        <el-timeline v-else class="run-events">
                            <el-timeline-item v-for="(event, index) in runEvents" :key="event.id" :timestamp="event.created_at" placement="top" :type="index === 0 ? 'primary' : 'info'">
                                <div class="run-event-header">
                                    <el-tag size="small" effect="plain">{{ getTaskEventLabel(event.event_type) }}</el-tag>
                                    <span>#{{ event.id }}</span>
                                </div>
                                <p class="run-event-message">{{ event.message || '-' }}</p>
                                <pre v-if="event.meta" class="drawer-code">{{ formatEventMeta(event.meta) }}</pre>
                            </el-timeline-item>
                        </el-timeline>
                    </el-collapse-item>
                </el-collapse>
            </template>
            <el-alert v-else-if="runDetailUnavailable" :title="t('system.task.incidents.runUnavailable')" type="warning" :closable="false" show-icon />
            <div v-else v-loading="runEventsLoading" class="run-detail-loading" />
            <template #footer>
                <div class="drawer-footer-actions">
                    <el-button @click="showRunDetailDrawer = false">{{ t('common.actions.close') }}</el-button>
                    <xl-action-buttons v-if="currentRunDetail" :buttons="drawerRunActionButtons" :scope="currentRunDetail" :max-visible-buttons="2" />
                </div>
            </template>
        </el-drawer>
    </div>
</template>

<script setup lang="ts">
import { RunState, TaskSource, TaskEvent, DetailMode, enumKey, isActiveRun, isFailedRun } from '@/constants/businessEnums'
import DetailHero from '@/components/detailDrawer/DetailHero.vue'
import DetailMetrics from '@/components/detailDrawer/DetailMetrics.vue'
import CodeValue from '@/components/detailDrawer/CodeValue.vue'
import { Timer } from '@element-plus/icons-vue'
import DetailGrid from '@/components/detailGrid/index.vue'
import DetailItem from '@/components/detailGrid/DetailItem.vue'
import { computed, onMounted, onActivated, onDeactivated, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import xlCollapsibleSearchBtn from '@/components/collapsibleSearchBtn/index.vue'
import xlTableList from '@/components/tableList/index.vue'
import xlActionButtons, { type ActionButtonConfig } from '@/components/actionButtons/index.vue'
import xlDateRangePicker from '@/components/dateRangePicker/index.vue'
import { useListPage } from '@/composables/useListPage'
import { useIntervalPolling } from '@/composables/useIntervalPolling'
import { useDictOptions } from '@/composables/useDictOptions'
import { createTaskRunQuery } from '@/modules/system/model'
import { parseTaskRunDrilldownQuery } from '@/modules/system/taskRunDrilldown'
import { formatCronIncidentReason } from '@/modules/system/cronRecordIncidents'
import { SYSTEM_DICT_TYPES, taskKindFallbackOptions, taskSourceFallbackOptions, taskRunStatusFallbackOptions, taskDetailRecordModeFallbackOptions } from '@/modules/system/dictOptions'
import { fetchTaskRunList, fetchTaskRunDetail, fetchTaskRunEvents, retryTaskByRunId, cancelTaskByRunId } from '@/modules/system/service'
import { Logger } from '@/utils/logger'
import { applyDateRangeToQuery } from '@/modules/log/helpers'
import dayjs from 'dayjs'
import type { TableColumn } from '@/types/common'
import type { TaskRun, TaskRunEvent } from '@/types/system'
import { CONFIRM_DIALOG_TITLE } from '@/constants/messages'

const props = defineProps<{ active: boolean }>()
let hasActivated = false
const TASK_RUN_DRILLDOWN_QUERY_KEYS = ['task_code', 'kind', 'source', 'status', 'time_basis', 'detail_start_time', 'detail_end_time', 'detail_start_at', 'detail_end_at'] as const

const { t } = useI18n()
const getTaskEventLabel = (value: number) => {
    const key = enumKey(TaskEvent, value)
    return key ? t(`system.task.eventLabels.${key}`) : '-'
}
const route = useRoute()
const router = useRouter()
const { options: taskKindOptions, tagMap: taskKindTagMap, load: loadTaskKindOptions } = useDictOptions(SYSTEM_DICT_TYPES.taskKind, taskKindFallbackOptions)
const { options: taskSourceOptions, tagMap: taskSourceTagMap, load: loadTaskSourceOptions } = useDictOptions(SYSTEM_DICT_TYPES.taskSource, taskSourceFallbackOptions)
const { options: taskRunStatusOptions, tagMap: taskRunStatusTagMap, load: loadTaskRunStatusOptions } = useDictOptions(SYSTEM_DICT_TYPES.taskRunStatus, taskRunStatusFallbackOptions)
const { options: detailRecordModeOptions, tagMap: detailRecordModeTagMap, load: loadDetailRecordModeOptions } = useDictOptions(SYSTEM_DICT_TYPES.taskDetailRecordMode, taskDetailRecordModeFallbackOptions)

const runQueryFormRef = ref<FormInstance>()
const runQuery = reactive(createTaskRunQuery())
const runDateRange = ref<[string, string] | []>([])
const operatingRunId = ref<number | string | null>(null)
const cancelRequests = reactive(new Set<TaskRun['id']>())

const showRunDetailDrawer = ref(false)
const currentRunDetail = ref<TaskRun | null>(null)
const runDetailUnavailable = ref(false)
const runEvents = ref<TaskRunEvent[]>([])
const runEventsLoading = ref(false)
const panelActivated = ref(true)
let detailRequestVersion = 0
const isCurrentDetailRequest = (version: number) => version === detailRequestVersion && showRunDetailDrawer.value && props.active && panelActivated.value

const drilldown = parseTaskRunDrilldownQuery(route.query as Record<string, unknown>)
Object.assign(runQuery, drilldown.filters)
let detailDateRange = drilldown.dateRange
if (detailDateRange) {
    const displayTime = (value: string) => (value.includes('T') ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : value)
    runDateRange.value = [displayTime(detailDateRange[0]), displayTime(detailDateRange[1])]
}

const clearDetailDateRange = () => {
    detailDateRange = null
}

const {
    loading: runLoading,
    items: runList,
    pagination: runPagination,
    getList: getRunList,
    handleSearch: handleRunSearch,
    handleSortChange: handleRunSortChange,
    handleReset: rawHandleRunReset,
} = useListPage<TaskRun, typeof runQuery>({
    query: runQuery,
    defaultQuery: createTaskRunQuery(),
    sortFields: ['id', 'task_code', 'duration_ms', 'started_at', 'finished_at'],
    queryFormRef: runQueryFormRef,
    transformParams: (query) => {
        const params = { ...query }
        // 统计下钻边界由服务器生成，旧格式也按服务器时区解释。只有手动选择才按浏览器时区转换。
        if (detailDateRange) {
            params.start_time = detailDateRange[0]
            params.end_time = detailDateRange[1]
        } else {
            applyDateRangeToQuery(params, runDateRange.value.length === 2 ? runDateRange.value : null)
        }
        return params
    },
    fetcher: async (params) => {
        try {
            return await fetchTaskRunList(params)
        } catch (error) {
            Logger.error('获取任务执行记录列表失败:', error)
            return {
                list: [],
                total: 0,
                page: params.page ?? 1,
                pageSize: params.per_page ?? 10,
            }
        }
    },
})

const handleRunReset = async () => {
    clearDetailDateRange()
    runDateRange.value = []
    const nextQuery = { ...route.query }
    for (const key of TASK_RUN_DRILLDOWN_QUERY_KEYS) delete nextQuery[key]
    await router.replace({ query: nextQuery })
    await rawHandleRunReset()
}

const formatPayload = (payload?: string) => {
    if (!payload) return '-'
    try {
        return JSON.stringify(JSON.parse(payload), null, 2)
    } catch {
        return payload
    }
}

const formatEventMeta = (meta: TaskRunEvent['meta']) => {
    if (!meta) return '-'
    if (typeof meta === 'string') {
        try {
            return JSON.stringify(JSON.parse(meta), null, 2)
        } catch {
            return meta
        }
    }
    return JSON.stringify(meta, null, 2)
}

const canRetryTaskRun = (row: TaskRun) => {
    return row.can_retry === true && isFailedRun(row.status)
}

const formatTaskRunOperator = (row: TaskRun) => {
    if (row.source !== TaskSource.manual) {
        return t('system.task.systemOperator')
    }
    if (row.trigger_account) {
        return row.trigger_account
    }
    return row.trigger_user_id ? `ID: ${row.trigger_user_id}` : '-'
}

const needsRunPolling = (status: number) => isActiveRun(status) || status === RunState.canceling

const runListPolling = useIntervalPolling(
    async ({ signal }) => {
        await getRunList()
        if (signal.aborted) return
    },
    {
        interval: 5000,
        when: () => props.active && panelActivated.value && runList.value.some((item) => needsRunPolling(item.status)),
        pauseWhenHidden: true,
    }
)

const detailPolling = useIntervalPolling(
    async ({ signal }) => {
        if (!props.active || !panelActivated.value || !currentRunDetail.value || !showRunDetailDrawer.value || runEventsLoading.value) return
        if (!needsRunPolling(currentRunDetail.value.status)) return
        const version = detailRequestVersion
        const runId = currentRunDetail.value.id
        try {
            const [detail, events] = await Promise.all([fetchTaskRunDetail(runId), fetchTaskRunEvents(runId)])
            if (signal.aborted || !isCurrentDetailRequest(version) || currentRunDetail.value?.id !== runId) return
            currentRunDetail.value = detail
            runEvents.value = events
        } catch (error) {
            if (signal.aborted || !isCurrentDetailRequest(version)) return
            Logger.error('轮询任务执行详情失败:', error)
        }
    },
    {
        interval: 5000,
        when: () => props.active && panelActivated.value && !!currentRunDetail.value && showRunDetailDrawer.value && !runEventsLoading.value,
        pauseWhenHidden: true,
    }
)

const invalidateDetailRequest = () => {
    detailRequestVersion += 1
    detailPolling.stop()
    runEventsLoading.value = false
}

const openRunDetail = async (runId: number | string, row: TaskRun | null = null) => {
    const version = ++detailRequestVersion
    detailPolling.stop()
    currentRunDetail.value = row
    runDetailUnavailable.value = false
    runEvents.value = []
    showRunDetailDrawer.value = true
    runEventsLoading.value = true
    try {
        const detail = await fetchTaskRunDetail(runId)
        if (!isCurrentDetailRequest(version)) return
        currentRunDetail.value = detail
        const events = await fetchTaskRunEvents(runId)
        if (!isCurrentDetailRequest(version)) return
        runEvents.value = events
        if (props.active && panelActivated.value && needsRunPolling(detail.status)) {
            detailPolling.start()
        }
    } catch (error) {
        if (!isCurrentDetailRequest(version)) return
        if (!currentRunDetail.value) runDetailUnavailable.value = true
        Logger.error('获取任务执行详情失败:', error)
    } finally {
        if (isCurrentDetailRequest(version)) runEventsLoading.value = false
    }
}

const handleRunDetail = (row: TaskRun) => openRunDetail(row.id, row)

watch(
    [() => props.active, () => route.query.run_id],
    ([active, runId]) => {
        if (active && typeof runId === 'string' && /^[1-9]\d*$/.test(runId)) {
            void openRunDetail(runId)
        }
    },
    { immediate: true }
)

const handleRetry = async (row: TaskRun) => {
    if (!canRetryTaskRun(row)) return
    const version = detailRequestVersion
    try {
        await ElMessageBox.confirm(t('system.task.retryConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
        operatingRunId.value = row.id
        await retryTaskByRunId(row.id)
        if (isCurrentDetailRequest(version) && currentRunDetail.value?.id === row.id) {
            await handleRunDetail(row)
        }
        ElMessage.success(t('common.result.operationSuccess'))
        await getRunList()
    } catch (error) {
        if (error === 'cancel' || error === 'close') return
        Logger.error('重试任务失败:', error)
    } finally {
        operatingRunId.value = null
    }
}

const refreshCanceledRun = async (row: TaskRun, version: number) => {
    const detailRefresh = isCurrentDetailRequest(version) && currentRunDetail.value?.id === row.id ? handleRunDetail(row) : undefined
    await Promise.all([getRunList(), detailRefresh])
}

const handleCancel = async (row: TaskRun, resend = false) => {
    if ((resend ? row.status !== RunState.canceling : !isActiveRun(row.status)) || cancelRequests.has(row.id)) return
    const version = detailRequestVersion
    cancelRequests.add(row.id)
    try {
        let reason = ''
        if (resend) {
            await ElMessageBox.confirm(t('system.task.resendCancelConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
        } else {
            const { value } = await ElMessageBox.prompt(t('system.task.cancelConfirm'), t(CONFIRM_DIALOG_TITLE), {
                type: 'warning',
                inputPlaceholder: t('system.task.cancelReasonPlaceholder'),
            })
            reason = value || ''
        }
        // 重新发送只投递信号，后端保留首次取消的原因和操作人。
        const result = await cancelTaskByRunId(row.id, reason)
        const status = result?.status
        const statusKey = enumKey(RunState, status)
        if (status === RunState.canceling) {
            ElMessage.success(t('system.task.cancelRequested'))
        } else if (status === RunState.canceled) {
            ElMessage.success(t('system.task.cancelCompleted'))
        } else if (statusKey && !isActiveRun(status)) {
            const label = taskRunStatusTagMap.value[RunState[statusKey]]?.text || taskRunStatusFallbackOptions().find((option) => option.value === status)?.label
            ElMessage.info(t('system.task.cancelAlreadyFinished', { status: label ?? status }))
        } else {
            ElMessage.success(t('common.result.operationSuccess'))
        }
        await refreshCanceledRun(statusKey ? { ...row, status: RunState[statusKey] } : row, version)
    } catch (error) {
        if (error === 'cancel' || error === 'close') return
        Logger.error('取消任务失败:', error)
        // 队列信号可能投递失败，取消意图仍可能已写入。
        await refreshCanceledRun(row, version)
    } finally {
        cancelRequests.delete(row.id)
    }
}

const runActionButtons = computed<ActionButtonConfig<TaskRun>[]>(() => [
    {
        permission: 'task:detail',
        text: t('common.actions.detail'),
        showIcon: false,
        click: (row: TaskRun) => handleRunDetail(row),
    },
    {
        permission: 'task:retry',
        text: t('system.task.retry'),
        showIcon: false,
        visible: (row: TaskRun) => canRetryTaskRun(row),
        disabled: (row: TaskRun) => operatingRunId.value === row.id,
        click: (row: TaskRun) => handleRetry(row),
    },
    {
        permission: 'task:cancel',
        text: t('system.task.cancel'),
        showIcon: false,
        visible: (row: TaskRun) => row.status !== RunState.canceling,
        disabled: (row: TaskRun) => !isActiveRun(row.status) || cancelRequests.has(row.id),
        click: (row: TaskRun) => handleCancel(row),
    },
    {
        permission: 'task:cancel',
        text: t('system.task.resendCancel'),
        showIcon: false,
        visible: (row: TaskRun) => row.status === RunState.canceling,
        disabled: (row: TaskRun) => cancelRequests.has(row.id),
        click: (row: TaskRun) => handleCancel(row, true),
    },
])

const drawerRunActionButtons = computed(() =>
    runActionButtons.value.slice(1).map((button) => ({
        ...button,
        link: false,
        type: button.permission === 'task:cancel' ? 'danger' : 'primary',
        visible: (row: TaskRun, index: number) => (button.permission !== 'task:cancel' || needsRunPolling(row.status)) && (button.visible?.(row, index) ?? true),
    }))
)

const runTableTitle = computed(
    () =>
        [
            { prop: 'id', sortable: 'custom', h_label: t('common.labels.id'), width: 80, align: 'center' },
            { prop: 'task_code', sortable: 'custom', h_label: t('system.task.code'), minWidth: 160, overflow: true },
            {
                prop: 'kind',
                h_label: t('system.task.kind'),
                width: 90,
                align: 'center',
                customRow: true,
                tag: taskKindTagMap.value,
            },
            {
                prop: 'status',
                h_label: t('common.labels.status'),
                width: 110,
                align: 'center',
                customRow: true,
                formatter: (row) => row.status || '-',
                tag: taskRunStatusTagMap.value,
            },
            {
                prop: 'source',
                h_label: t('system.task.source'),
                width: 100,
                align: 'center',
                customRow: true,
                tag: taskSourceTagMap.value,
            },
            { prop: 'trigger_account', h_label: t('system.task.operator'), width: 120, align: 'center', formatter: formatTaskRunOperator },
            {
                prop: 'detail_record_mode',
                h_label: t('system.task.detailRecordMode'),
                width: 120,
                align: 'center',
                customRow: true,
                tag: detailRecordModeTagMap.value,
            },
            { prop: 'attempt', h_label: t('system.task.attempt'), width: 80, align: 'center' },
            { prop: 'max_retry', h_label: t('system.task.maxRetry'), width: 90, align: 'center' },
            { prop: 'retry_seq', h_label: t('system.task.retrySeq'), width: 90, align: 'center', formatter: (row) => row.retry_seq || '-' },
            { prop: 'retry_of_run_id', h_label: t('system.task.retryOfRunId'), width: 120, align: 'center', formatter: (row) => row.retry_of_run_id || '-' },
            { prop: 'duration_ms', sortable: 'custom', h_label: t('system.task.durationMs'), width: 110, align: 'center' },
            { prop: 'started_at', sortable: 'custom', h_label: t('system.task.startedAt'), width: 160, align: 'center' },
            { prop: 'finished_at', sortable: 'custom', h_label: t('system.task.finishedAt'), width: 160, align: 'center' },
            { prop: 'error_message', h_label: t('system.task.errorMessage'), minWidth: 180, overflow: true },
        ] as TableColumn<TaskRun>[]
)

watch(
    showRunDetailDrawer,
    (val) => {
        if (!val) invalidateDetailRequest()
    },
    { flush: 'sync' }
)

watch(
    () => props.active,
    (val) => {
        if (val) {
            runListPolling.resume()
            if (panelActivated.value && showRunDetailDrawer.value && currentRunDetail.value && !runEventsLoading.value) {
                void handleRunDetail(currentRunDetail.value)
            }
        } else {
            runListPolling.pause()
            invalidateDetailRequest()
        }
    }
)

defineExpose({
    refresh: getRunList,
})

onMounted(async () => {
    await Promise.all([loadTaskKindOptions(), loadTaskSourceOptions(), loadTaskRunStatusOptions(), loadDetailRecordModeOptions()])
    await getRunList()
    if (props.active) runListPolling.start()
})

onActivated(() => {
    panelActivated.value = true
    if (!hasActivated) {
        hasActivated = true
        return
    }
    void getRunList()
    if (props.active) runListPolling.resume()
    if (props.active && showRunDetailDrawer.value && currentRunDetail.value && !runEventsLoading.value) {
        void handleRunDetail(currentRunDetail.value)
    }
})

onDeactivated(() => {
    panelActivated.value = false
    runListPolling.pause()
    invalidateDetailRequest()
})

onBeforeUnmount(invalidateDetailRequest)
</script>

<style scoped lang="scss">
.run-detail-loading {
    min-height: 120px;
}

.drawer-footer-actions :deep(.xl-action-buttons) {
    width: auto;
}

:deep(.el-form-item) {
    width: 100%;
}
.run-timeline {
    padding-left: 5px;
    margin-bottom: -16px;
}
.run-events {
    padding: 16px 0 0 5px;
}
.run-event-header {
    display: flex;
    align-items: center;
    gap: 12px;
    span {
        color: var(--el-text-color-secondary);
    }
}
.run-event-message {
    margin: 10px 0;
    overflow-wrap: anywhere;
}
.retry-reason {
    color: var(--el-text-color-secondary);
    font-size: 12px;
    margin-left: 6px;
}
</style>
