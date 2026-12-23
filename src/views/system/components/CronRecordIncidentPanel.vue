<script setup lang="ts">
import dayjs from 'dayjs'
import { onActivated, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import xlDateRangePicker from '@/components/dateRangePicker/index.vue'
import { useListPage } from '@/composables/useListPage'
import { applyDateRangeToQuery } from '@/modules/log/helpers'
import { formatCronIncidentReason } from '@/modules/system/cronRecordIncidents'
import { fetchCronRecordIncidents } from '@/modules/system/service'
import type { CronRecordIncident, CronRecordIncidentPhase } from '@/types/system'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const query = reactive({ task_code: '', phase: '' as CronRecordIncidentPhase | '', page: 1, per_page: 10 })
const dateRange = ref<[] | [string, string] | null>(null)
const dataState = ref<'unavailable' | 'partial' | 'available' | null>(null)

const syncRouteFilters = () => {
    const { task_code, phase, start_time, end_time } = route.query
    query.task_code = typeof task_code === 'string' ? task_code : ''
    query.phase = phase === 'start' || phase === 'finish' ? phase : ''
    const start = dayjs(typeof start_time === 'string' ? start_time : null)
    const end = dayjs(typeof end_time === 'string' ? end_time : null)
    dateRange.value = start.isValid() && end.isValid() ? [start.format('YYYY-MM-DD HH:mm:ss'), end.format('YYYY-MM-DD HH:mm:ss')] : null
}

const appliedQuery = { ...query }
const applyFilters = () => {
    Object.assign(appliedQuery, query)
    applyDateRangeToQuery(appliedQuery, dateRange.value)
}

interface IncidentListPage {
    list: CronRecordIncident[]
    total: number
    page?: number
    pageSize?: number
    dataState: NonNullable<typeof dataState.value>
}
const fetchPage = async (params: typeof query): Promise<IncidentListPage> => {
    const result = await fetchCronRecordIncidents(params)
    if (!result.available) return { list: [], total: 0, dataState: 'unavailable' } as const
    const page = result.incidents
    return { list: page.items, total: page.total, page: page.page, pageSize: page.per_page, dataState: result.partial ? 'partial' : 'available' } as const
}
const { items, loading, pagination, getList, handleSearch: searchFirstPage } = useListPage<CronRecordIncident, typeof query>({
    query: appliedQuery,
    fetcher: fetchPage,
    onSuccess: (result) => {
        dataState.value = (result as IncidentListPage).dataState
    },
    onError: () => {
        dataState.value = 'unavailable'
    },
})

const handleSearch = () => {
    applyFilters()
    return searchFirstPage()
}

const openRun = (runId: number) => {
    void router.push({ path: '/task/center', query: { tab: 'run', run_id: String(runId) } })
}

watch(
    () => [route.query.task_code, route.query.phase, route.query.start_time, route.query.end_time, route.query.tab],
    () => {
        if (route.query.tab !== 'incidents') return
        syncRouteFilters()
        void handleSearch()
    }
)
onActivated(() => {
    syncRouteFilters()
    applyFilters()
    void getList()
})
</script>

<template>
    <section class="xl-container" v-loading="loading" aria-labelledby="cron-incidents-heading">
        <h2 id="cron-incidents-heading" class="incident-heading">{{ t('system.task.incidents.title') }}</h2>
        <el-form class="incident-filters" inline @submit.prevent="handleSearch">
            <el-form-item :label="t('system.task.code')">
                <el-input v-model="query.task_code" maxlength="120" clearable />
            </el-form-item>
            <el-form-item :label="t('system.task.incidents.phase')">
                <el-select v-model="query.phase" clearable class="incident-phase">
                    <el-option :label="t('system.task.incidents.start')" value="start" />
                    <el-option :label="t('system.task.incidents.finish')" value="finish" />
                </el-select>
            </el-form-item>
            <el-form-item :label="t('system.task.incidents.timeRange')">
                <xl-date-range-picker v-model="dateRange" />
            </el-form-item>
            <el-form-item>
                <el-button type="primary" native-type="submit">{{ t('common.actions.search') }}</el-button>
            </el-form-item>
        </el-form>

        <el-alert v-if="dataState === 'unavailable'" :title="t('system.task.incidents.unavailable')" :description="t('system.task.incidents.checkLogs')" type="warning" :closable="false" show-icon />
        <template v-else-if="dataState">
            <el-alert v-if="dataState === 'partial'" :title="t('system.task.incidents.partial')" type="warning" :closable="false" show-icon class="xl-m-bottom-16" />
            <el-table :data="items" row-key="id" :empty-text="t('system.task.incidents.empty')">
                <!-- @vue-generic {CronRecordIncident} -->
                <el-table-column :label="t('system.task.incidents.occurredAt')" width="168">
                    <template #default="{ row }">{{ dayjs(row.occurred_at).format('YYYY-MM-DD HH:mm:ss') }}</template>
                </el-table-column>
                <el-table-column prop="task_code" :label="t('system.task.code')" min-width="145" show-overflow-tooltip />
                <!-- @vue-generic {CronRecordIncident} -->
                <el-table-column :label="t('system.task.incidents.phase')" width="156">
                    <template #default="{ row }">
                        <el-tag :type="row.phase === 'start' ? 'danger' : 'warning'">{{ t(`system.task.incidents.${row.phase}`) }}</el-tag>
                    </template>
                </el-table-column>
                <!-- @vue-generic {CronRecordIncident} -->
                <el-table-column :label="t('system.task.incidents.reason')" min-width="240">
                    <template #default="{ row }">
                        <div>{{ formatCronIncidentReason(row, t) }}</div>
                        <div v-if="row.id" class="incident-reference">{{ t('system.task.incidents.id') }} {{ row.id }}</div>
                    </template>
                </el-table-column>
                <el-table-column prop="attempts" :label="t('system.task.incidents.attempts')" width="96" />
                <!-- @vue-generic {CronRecordIncident} -->
                <el-table-column :label="t('system.task.runTab')" min-width="92">
                    <template #default="{ row }">
                        <el-button v-if="row.run_id" v-permission="'task:detail'" link type="primary" @click="openRun(row.run_id)">#{{ row.run_id }}</el-button>
                        <span v-else>—</span>
                    </template>
                </el-table-column>
            </el-table>
            <el-pagination
                v-if="pagination.total > 0"
                class="incident-pagination"
                layout="total, prev, pager, next"
                :total="pagination.total"
                :page-size="pagination.pageSize"
                :current-page="pagination.page"
                @current-change="pagination.pageChange"
            />
        </template>
    </section>
</template>

<style scoped>
.incident-heading {
    margin: 0 0 16px;
    font-size: 16px;
}

.incident-phase {
    min-width: 180px;
}

.incident-reference {
    font-size: var(--xl-font-sm, 12px);
    line-height: 1.5;
    color: var(--el-text-color-secondary);
    overflow-wrap: anywhere;
}

.incident-pagination {
    justify-content: flex-end;
    margin-top: 16px;
}
</style>
