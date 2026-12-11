<template>
    <div>
        <div class="xl-container xl-m-bottom-16">
            <el-form ref="cronQueryFormRef" class="xl-search-form" :model="cronQuery" @submit.prevent="handleCronSearch" @keydown.enter.prevent="handleCronSearch">
                <el-row id="cronSearchForm" :gutter="20">
                    <el-col :span="5">
                        <el-form-item :label="t('system.task.code')" prop="task_code">
                            <el-input v-model.trim="cronQuery.task_code" :placeholder="t('system.task.codePlaceholder')" clearable />
                        </el-form-item>
                    </el-col>
                    <el-col :span="4">
                        <el-form-item :label="t('common.labels.status')" prop="last_status">
                            <el-select v-model="cronQuery.last_status" clearable>
                                <el-option v-for="item in cronRunStatusOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <xl-collapsible-search-btn :loading="cronLoading" :maxShow="2" @search="handleCronSearch" @reset="handleCronReset" :modelRef="cronQueryFormRef" nodeName="#cronSearchForm > .el-col" />
                </el-row>
            </el-form>
        </div>

        <div class="xl-container">
            <el-alert class="xl-m-bottom-10" :title="t('system.task.cronScheduleNotice')" type="info" show-icon />
            <xl-table-list :loading="cronLoading" :data="cronList" :tableTitle="cronTableTitle" :pagination="cronPagination" @sort-change="handleCronSortChange">
                <template #td="{ item, val, row }">
                    <span v-if="item.prop === 'last_status' && val === 0">{{ t('system.task.neverExecuted') }}</span>
                    <template v-else-if="item.tag">
                        <el-tag v-if="val !== undefined && val !== null && val !== '' && val !== '-' && item.tag[val as string | number]" :type="item.tag[val as string | number]?.type || 'info'">
                            {{ item.tag[val as string | number]?.text || val }}
                        </el-tag>
                    </template>
                    <div v-else-if="item.prop === 'cron_spec'" class="cron-spec-cell">
                        <span class="cron-spec-value">{{ row.cron_spec || '-' }}</span>
                        <span v-if="row.cron_spec_description" class="cron-spec-description">{{ row.cron_spec_description }}</span>
                    </div>
                    <span v-else>{{ val }}</span>
                </template>
            </xl-table-list>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onActivated, reactive, ref } from 'vue'
import { RunState } from '@/constants/businessEnums'
import { type FormInstance } from 'element-plus'
import { useI18n } from 'vue-i18n'
import xlCollapsibleSearchBtn from '@/components/collapsibleSearchBtn/index.vue'
import xlTableList from '@/components/tableList/index.vue'
import { useListPage } from '@/composables/useListPage'
import { useDictOptions } from '@/composables/useDictOptions'
import { createCronTaskStateQuery } from '@/modules/system/model'
import { SYSTEM_DICT_TYPES, taskRunStatusFallbackOptions } from '@/modules/system/dictOptions'
import { fetchCronTaskStateList } from '@/modules/system/service'
import { Logger } from '@/utils/logger'
import type { TableColumn } from '@/types/common'
import type { CronTaskState } from '@/types/system'

const { t } = useI18n()
const { options: taskRunStatusOptions, tagMap: taskRunStatusTagMap, load: loadTaskRunStatusOptions } = useDictOptions(SYSTEM_DICT_TYPES.taskRunStatus, taskRunStatusFallbackOptions)
const cronRunStatusOptions = computed(() => taskRunStatusOptions.value.filter((item) => Number(item.value) !== RunState.canceling))

const cronQueryFormRef = ref<FormInstance>()
const cronQuery = reactive(createCronTaskStateQuery())

const {
    loading: cronLoading,
    items: cronList,
    pagination: cronPagination,
    getList: getCronList,
    handleSearch: handleCronSearch,
    handleSortChange: handleCronSortChange,
    handleReset: handleCronReset,
} = useListPage<CronTaskState, typeof cronQuery>({
    query: cronQuery,
    sortFields: ['id', 'task_code', 'next_run_at', 'updated_at'],
    queryFormRef: cronQueryFormRef,
    fetcher: async (params) => {
        try {
            return await fetchCronTaskStateList(params)
        } catch (error) {
            Logger.error('获取定时任务状态失败:', error)
            return {
                list: [],
                total: 0,
                page: params.page ?? 1,
                pageSize: params.per_page ?? 10,
            }
        }
    },
})

const cronTableTitle = computed(
    () =>
        [
            { prop: 'id', sortable: 'custom', h_label: t('common.labels.id'), width: 80, align: 'center' },
            { prop: 'task_code', sortable: 'custom', h_label: t('system.task.code'), minWidth: 160, overflow: true },
            { prop: 'cron_spec', h_label: t('system.task.cronSpec'), minWidth: 190, customRow: true },
            {
                prop: 'last_status',
                h_label: t('system.task.lastStatus'),
                width: 120,
                align: 'center',
                customRow: true,
                tag: taskRunStatusTagMap.value,
            },
            {
                prop: 'last_sync_status',
                h_label: t('system.task.lastSyncStatus'),
                width: 130,
                align: 'center',
                tag: {
                    0: { text: t('system.task.neverSynced'), type: 'info' },
                    [RunState.success]: { text: t('system.task.options.status.succeeded'), type: 'success' },
                    [RunState.failed]: { text: t('system.task.options.status.failed'), type: 'danger' },
                },
            },
            { prop: 'next_run_at', sortable: 'custom', h_label: t('system.task.nextRunAt'), width: 160, align: 'center' },
            { prop: 'last_started_at', h_label: t('system.task.startedAt'), width: 160, align: 'center' },
            { prop: 'last_finished_at', h_label: t('system.task.finishedAt'), width: 160, align: 'center' },
            { prop: 'last_success_at', h_label: t('system.task.lastSuccessAt'), width: 160, align: 'center' },
            { prop: 'last_failed_at', h_label: t('system.task.lastFailedAt'), width: 160, align: 'center' },
            { prop: 'last_stats_window_start', h_label: t('system.task.lastStatsWindowStart'), width: 170, align: 'center' },
            { prop: 'updated_at', sortable: 'custom', h_label: t('common.labels.updatedAt'), width: 160, align: 'center' },
            { prop: 'last_error', h_label: t('system.task.lastError'), minWidth: 200, overflow: true },
        ] as TableColumn<CronTaskState>[]
)

onMounted(async () => {
    await loadTaskRunStatusOptions()
    await getCronList()
})

let hasActivated = false
onActivated(() => {
    if (!hasActivated) {
        hasActivated = true
        return
    }
    void getCronList()
})
</script>

<style scoped lang="scss">
:deep(.el-form-item) {
    width: 100%;
}

.cron-spec-cell {
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.35;
}

.cron-spec-value {
    font-family: var(--xl-font-family-mono, monospace);
}

.cron-spec-description {
    color: var(--el-text-color-secondary);
    font-size: 12px;
}
</style>
