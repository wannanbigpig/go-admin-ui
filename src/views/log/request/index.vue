<template>
    <div>
        <PageHeading :title="t(isSelfMode ? 'log.request.myTitle' : 'log.request.title')" :description="t(isSelfMode ? 'log.request.myPageDescription' : 'log.request.pageDescription')" />
        <xl-pro-table :key="mode" :loading="loading" :data="logList" :table-title="tableTitle" :pagination="pagination" @sort-change="handleSortChange">
            <template #search>
                <el-form class="xl-search-form" ref="queryFormRef" size="default" :model="queryWhere" @submit.prevent="handleSearch">
                    <el-row id="searchForm" :gutter="20">
                        <el-col v-if="!isSelfMode" :span="5">
                            <el-form-item :label="t('log.request.requestId')" prop="request_id">
                                <el-input name="request_id" :placeholder="t('log.request.inputRequestId')" v-model.trim="queryWhere.request_id" clearable></el-input>
                            </el-form-item>
                        </el-col>
                        <el-col :span="5">
                            <el-form-item :label="t('log.request.operationName')" prop="operation_name">
                                <el-input name="operation_name" :placeholder="t('log.request.inputOperationName')" v-model.trim="queryWhere.operation_name" clearable></el-input>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="isSelfMode" :span="5">
                            <el-form-item :label="t('log.request.scope')" prop="scope">
                                <el-select name="scope" v-model="queryWhere.scope" :placeholder="t('log.request.selectScope')">
                                    <el-option v-for="item in selfScopeOptions" :key="item.value" :label="t(item.label)" :value="item.value" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="5">
                            <el-form-item :label="t('log.request.route')" prop="base_url">
                                <el-input name="base_url" :placeholder="t('log.request.inputRoute')" v-model.trim="queryWhere.base_url" clearable></el-input>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="5">
                            <el-form-item :label="t('log.request.operatorAccount')" prop="operator_account">
                                <el-input name="operator_account" :placeholder="t('log.request.inputAccount')" v-model.trim="queryWhere.operator_account" clearable></el-input>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="5">
                            <el-form-item :label="t('log.request.operatorId')" prop="operator_id">
                                <el-select
                                    name="operator_id"
                                    v-model="queryWhere.operator_id"
                                    filterable
                                    remote
                                    clearable
                                    reserve-keyword
                                    :remote-method="remoteSearchOperators"
                                    :loading="operatorLoading"
                                    :placeholder="t('log.request.inputOperatorId')"
                                >
                                    <el-option v-for="item in operatorOptions" :key="item.id" :label="item.nickname ? `${item.username} (${item.nickname})` : item.username" :value="item.id" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col :span="5">
                            <el-form-item :label="t('log.request.ip')" prop="ip">
                                <el-input name="ip" :placeholder="t('log.request.inputIp')" v-model.trim="queryWhere.ip" clearable></el-input>
                            </el-form-item>
                        </el-col>
                        <el-col :span="4">
                            <el-form-item :label="t('log.request.operationStatus')" prop="operation_status">
                                <el-select name="operation_status" v-model="queryWhere.operation_status" clearable :placeholder="t('log.request.selectStatus')">
                                    <el-option :label="t('common.status.success')" :value="0" />
                                    <el-option :label="t('common.status.failed')" :value="1" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="4">
                            <el-form-item :label="t('log.request.highRisk')" prop="is_high_risk">
                                <el-select name="is_high_risk" v-model="queryWhere.is_high_risk" clearable :placeholder="t('log.request.selectHighRisk')">
                                    <el-option :label="t('common.yes')" :value="1" />
                                    <el-option :label="t('common.no')" :value="0" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="4">
                            <el-form-item :label="t('log.request.dataChange')" prop="has_change_diff">
                                <el-select name="has_change_diff" v-model="queryWhere.has_change_diff" clearable :placeholder="t('log.request.selectDataChange')">
                                    <el-option :label="t('log.request.onlyDataChange')" :value="1" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="4">
                            <el-form-item :label="t('log.request.method')" prop="method">
                                <el-select name="method" v-model="queryWhere.method" clearable :placeholder="t('log.request.selectMethod')">
                                    <el-option v-for="item in methodOptions" :key="item.value" :label="item.label" :value="item.value" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="4">
                            <el-form-item :label="t('log.request.requestKind')" prop="request_kind">
                                <el-select name="request_kind" v-model="requestKindValue" clearable :placeholder="t('log.request.selectRequestKind')">
                                    <el-option v-for="item in requestKindOptions" :key="item.value" :label="t(item.label)" :value="item.value" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col v-if="!isSelfMode" :span="4">
                            <el-form-item :label="t('log.request.executionTimeScope')" prop="execution_time_scope">
                                <el-select name="execution_time_scope" v-model="executionTimeScopeValue" clearable :placeholder="t('log.request.selectExecutionTimeScope')">
                                    <el-option v-for="item in executionTimeScopeOptions" :key="item.value" :label="t(item.label)" :value="item.value" />
                                </el-select>
                            </el-form-item>
                        </el-col>
                        <el-col class="xl-search-range" :span="8">
                            <el-form-item :label="t('log.request.createdAt')" prop="dateRange">
                                <xl-date-range-picker v-model="dateRange" />
                            </el-form-item>
                        </el-col>
                        <xl-collapsible-search-btn :loading="loading" :maxShow="4" @reset="handleReset" :modelRef="queryFormRef" nodeName="#searchForm > .el-col" />
                    </el-row>
                </el-form>
            </template>

            <template #actions>
                <template v-if="!isSelfMode">
                    <xl-action-button v-permission="'requestLog:export'" type="primary" :show-icon="false" :text="t('log.request.export')" :loading="exporting" @click="exportCsv" />
                    <xl-action-button v-permission="'requestLog:maskConfig'" type="default" :show-icon="false" :text="t('log.request.maskConfig')" @click="openMaskConfigDialog" />
                </template>
            </template>

            <template #td="{ item, val, row }">
                <span v-if="item.prop === 'change_summary'" class="self-list-summary" data-testid="self-list-summary" :title="formatSelfOperationSummary(row)">
                    {{ formatSelfOperationSummary(row) }}
                </span>
                <div v-else-if="item.prop === 'self_terminal'" class="self-terminal">
                    <span>{{ formatIpAddress(row.ip, row.ip_location) }}</span>
                    <small>{{ [row.os, row.browser].filter(Boolean).join(' / ') || '-' }}</small>
                </div>
                <div v-else-if="item.prop === 'self_tags'" class="self-tags">
                    <el-tag v-if="row.is_high_risk" size="small" type="danger">{{ t('log.request.highRisk') }}</el-tag>
                    <el-tag v-if="row.change_summary?.has_changes" size="small" type="warning">{{ t('log.request.dataChange') }}</el-tag>
                    <span v-if="!row.is_high_risk && !row.change_summary?.has_changes">-</span>
                </div>
                <el-tag v-else-if="item.tag" :type="item.tag[val as keyof typeof item.tag]?.type || 'info'">
                    {{ item.tag[val as keyof typeof item.tag]?.text || val }}
                </el-tag>
                <template v-else-if="item.prop === 'operation_status'">
                    <el-tag :type="Number(val) === 0 ? 'success' : 'danger'">
                        {{ Number(val) === 0 ? t('common.status.success') : t('common.status.failed') }}
                    </el-tag>
                </template>
                <template v-else-if="item.prop === 'response_status'">
                    <el-tag v-if="val !== null && val !== undefined && val !== ''" :type="getResponseStatusTagType(Number(val))">{{ val }}</el-tag>
                    <span v-else>-</span>
                </template>
                <template v-else-if="item.prop === 'execution_time_us'">
                    <div class="request-log-duration">
                        <span>{{ formatExecutionTimeDisplay(row) }}</span>
                        <el-tag v-if="!isSelfMode" size="small" effect="plain" :type="getExecutionTimeScopeTagType(row.execution_time_scope)">
                            {{ getExecutionTimeScopeText(row.execution_time_scope) }}
                        </el-tag>
                    </div>
                </template>
                <span v-else>
                    {{ val }}
                </span>
            </template>
            <template #operation>
                <!-- @vue-generic {RequestLog} -->
                <el-table-column width="100" :label="t('common.labels.operation')" align="center" fixed="right">
                    <template #default="scope">
                        <xl-action-button v-if="isSelfMode" type="primary" link :show-icon="false" :text="t('common.actions.detail')" @click="openDetailDrawer(scope.row)" />
                        <xl-action-button v-else v-permission="'requestLog:detail'" :button-info="detailButtonInfo" type="primary" link :show-icon="false" @click="openDetailDrawer(scope.row)" />
                    </template>
                </el-table-column>
            </template>
        </xl-pro-table>

        <el-drawer v-model="showDetailDrawer" class="xl-detail-drawer" :title="t('log.request.detailTitle')" direction="rtl" size="min(100vw, var(--xl-drawer-lg))" destroy-on-close>
            <div v-loading="detailLoading" :element-loading-text="t('log.request.loadingText')" class="detail-content">
                <el-alert v-if="detailFailed" type="error" :title="t('log.detailLoadFailed')" :closable="false" show-icon>
                    <el-button link type="primary" @click="retryDetail">{{ t('common.actions.retry') }}</el-button>
                </el-alert>
                <template v-else-if="currentDetail">
                    <DetailHero :title="currentDetail.operation_name || '-'" :subtitle="[adminDetail?.operator_account, currentDetail.created_at].filter(Boolean).join(' · ')">
                        <template #icon>
                            <el-icon><Document /></el-icon>
                        </template>
                        <template #status>
                            <el-tag :aria-label="t('log.request.operationStatus')" :type="currentDetail.operation_status === 0 ? 'success' : 'danger'">
                                {{ currentDetail.operation_status === 0 ? t('common.status.success') : t('common.status.failed') }}
                            </el-tag>
                        </template>
                    </DetailHero>
                    <div v-if="adminDetail" class="request-endpoint" :aria-label="t('log.request.operationApi')">
                        <el-tag :type="getMethodTagType(adminDetail.method)">{{ adminDetail.method || '-' }}</el-tag>
                        <code>{{ adminDetail.base_url || '-' }}</code>
                    </div>
                    <DetailMetrics :items="detailMetrics" />
                    <DetailGrid variant="plain" :title="t('log.request.requestInfo')" class="drawer-section">
                        <DetailItem v-if="adminDetail" :label="t('log.request.requestId')" :span="2"><CodeValue :value="adminDetail.request_id" :label="t('log.request.requestId')" /></DetailItem>
                        <DetailItem :label="t('common.labels.ipAddress')" :span="2">{{ formatIpAddress(currentDetail.ip, currentDetail.ip_location) }}</DetailItem>
                        <DetailItem v-if="adminDetail" :label="t('log.request.operatorAccount')">{{ adminDetail.operator_account || '-' }}</DetailItem>
                        <DetailItem v-if="adminDetail" :label="t('log.request.operatorName')">{{ adminDetail.operator_name || '-' }}</DetailItem>
                        <DetailItem v-if="adminDetail" :label="t('log.request.requestKind')">{{ adminDetail.request_kind ? getRequestKindText(adminDetail.request_kind) : '-' }}</DetailItem>
                        <DetailItem :label="t('log.login.os')">{{ currentDetail.os || '-' }}</DetailItem>
                        <DetailItem :label="t('log.login.browser')">{{ currentDetail.browser || '-' }}</DetailItem>
                        <DetailItem :label="t('log.request.createdAt')" :span="2">{{ currentDetail.created_at || '-' }}</DetailItem>
                    </DetailGrid>
                    <section v-if="selfDetail?.change_summary?.has_changes" class="drawer-section">
                        <h3 class="drawer-section-title">{{ t('log.request.changeSummary') }}</h3>
                        <ul v-if="selfChangeRows.length" class="self-change-summary" role="list" data-testid="self-change-summary">
                            <li v-for="(item, index) in selfChangeRows" :key="index" class="self-change-summary__row" :class="{ 'self-change-summary__row--action': item.change_type === ChangeKind.action }">
                                <span class="self-change-summary__label">{{ item.label }}</span>
                                <span v-if="item.change_type === ChangeKind.created" class="self-change-summary__value" :class="{ 'is-unset': item.after === unsetChangeText }">
                                    {{ item.after }}
                                </span>
                                <I18nT v-else-if="item.change_type === ChangeKind.updated" keypath="log.request.changeUpdated" scope="global" tag="span">
                                    <template #before>{{ item.before }}</template>
                                    <template #after>
                                        <span class="self-change-summary__value" :class="{ 'is-unset': item.after === unsetChangeText }">{{ item.after }}</span>
                                    </template>
                                </I18nT>
                                <I18nT v-else-if="item.change_type === ChangeKind.removed" keypath="log.request.changeRemoved" scope="global" tag="span">
                                    <template #before>{{ item.before }}</template>
                                </I18nT>
                                <span v-else-if="item.change_type !== ChangeKind.action">{{ t('log.request.changeProtected') }}</span>
                            </li>
                        </ul>
                        <p v-if="selfDetail.change_summary.omitted_count" class="self-change-summary__note">
                            {{ t('log.request.changeOmitted', { count: selfDetail.change_summary.omitted_count }) }}
                        </p>
                        <p v-else-if="!selfChangeRows.length" class="self-change-summary__note">
                            {{ t('log.request.changeUnknown') }}
                        </p>
                    </section>

                    <template v-if="adminDetail">
                        <el-collapse v-model="activeCollapse" class="drawer-disclosures">
                            <el-collapse-item name="terminal" :title="t('log.request.terminalSession')">
                                <DetailGrid variant="plain" :columns="1">
                                    <DetailItem :label="t('log.request.jwtId')"><CodeValue :value="adminDetail.jwt_id" :label="t('log.request.jwtId')" /></DetailItem>
                                    <DetailItem :label="t('log.request.userAgent')">{{ adminDetail.user_agent || '-' }}</DetailItem>
                                </DetailGrid>
                            </el-collapse-item>
                        </el-collapse>
                        <el-tabs v-model="activeDetailTab" class="request-data-tabs">
                            <el-tab-pane name="request" :label="t('log.request.requestData')">
                                <template v-for="field in requestDataFields" :key="field.key">
                                    <section v-if="adminDetail[field.key]" class="request-data-section">
                                        <h4>{{ t(field.label) }}</h4>
                                        <pre class="drawer-code">{{ formatJson(adminDetail[field.key] || '') }}</pre>
                                    </section>
                                </template>
                                <el-empty v-if="!adminDetail.request_headers && !adminDetail.request_query && !adminDetail.request_body" :description="t('common.noData')" :image-size="64" />
                            </el-tab-pane>
                            <el-tab-pane name="response" :label="t('log.request.responseBody')" lazy>
                                <section v-if="adminDetail.response_header" class="request-data-section">
                                    <h4>{{ t('log.request.responseHeader') }}</h4>
                                    <pre class="drawer-code">{{ formatJson(adminDetail.response_header) }}</pre>
                                </section>
                                <pre class="drawer-code">{{ formatJson(adminDetail.response_body || '') }}</pre>
                            </el-tab-pane>
                            <el-tab-pane name="audit" :label="t('log.request.auditChanges')" lazy>
                                <pre v-if="adminDetail.change_diff" class="drawer-code">{{ formatJson(adminDetail.change_diff) }}</pre>
                                <el-empty v-else :description="t('common.noData')" :image-size="64" />
                            </el-tab-pane>
                        </el-tabs>
                    </template>
                </template>
            </div>
            <template #footer>
                <div class="drawer-footer-actions">
                    <el-button @click="showDetailDrawer = false">{{ t('common.actions.close') }}</el-button>
                </div>
            </template>
        </el-drawer>
    </div>
</template>

<script setup lang="ts">
import { ProtocolKind, TimeScope, AuditScope, ChangeKind } from '@/constants/businessEnums'
import PageHeading from '@/components/pageHeading/index.vue'
import DetailHero from '@/components/detailDrawer/DetailHero.vue'
import DetailMetrics from '@/components/detailDrawer/DetailMetrics.vue'
import CodeValue from '@/components/detailDrawer/CodeValue.vue'
import { Document } from '@element-plus/icons-vue'
import type { TabPaneName } from 'element-plus'
import DetailGrid from '@/components/detailGrid/index.vue'
import DetailItem from '@/components/detailGrid/DetailItem.vue'
import xlCollapsibleSearchBtn from '@/components/collapsibleSearchBtn/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlDateRangePicker from '@/components/dateRangePicker/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePermission } from '@/composables/usePermission'
import { useRequestLogPage } from '@/modules/log/useRequestLogPage'
import { getAdminUserOptions, type AdminUserOption } from '@/api/adminUser'
import { normalizeArrayData } from '@/modules/shared/response'
import { Logger } from '@/utils/logger'
import { EXECUTION_TIME_SCOPE_ALL_VALUE, EXECUTION_TIME_SCOPE_FILTER_OPTIONS, LOG_METHOD_OPTIONS, REQUEST_KIND_ALL_VALUE, REQUEST_KIND_FILTER_OPTIONS } from '@/modules/log/model'
import { parseRequestLogRouteQuery } from '@/modules/dashboard/activity'
import type { TableColumn } from '@/types/common'
import type { ExecutionTimeScope, RequestKind, RequestLog, RequestLogSelfDetail, RequestLogSelfScope } from '@/types/log'
import { I18nT, useI18n } from 'vue-i18n'

const props = withDefaults(
    defineProps<{
        mode?: 'admin' | 'self'
    }>(),
    { mode: 'admin' }
)
const mode = toRef(props, 'mode')
const isSelfMode = computed(() => mode.value === 'self')

const { getButtonInfoFull, checkPermission } = usePermission()
const detailButtonInfo = getButtonInfoFull('requestLog:detail')
const { t } = useI18n()
const route = useRoute()
const requestKindOptions = REQUEST_KIND_FILTER_OPTIONS
const executionTimeScopeOptions = EXECUTION_TIME_SCOPE_FILTER_OPTIONS
const methodOptions = LOG_METHOD_OPTIONS
const selfScopeOptions: Array<{ value: RequestLogSelfScope; label: string }> = [
    { value: AuditScope.regular, label: 'log.request.scopeRegular' },
    { value: AuditScope.all, label: 'log.request.scopeAll' },
    { value: AuditScope.important, label: 'log.request.scopeImportant' },
    { value: AuditScope.changes, label: 'log.request.scopeChanges' },
    { value: AuditScope.failed, label: 'log.request.scopeFailed' },
    { value: AuditScope.high_risk, label: 'log.request.scopeHighRisk' },
    { value: AuditScope.self_reads, label: 'log.request.scopeSelfReads' },
]

const {
    loading,
    logList,
    pagination,
    queryFormRef,
    queryWhere,
    dateRange,
    showDetailDrawer,
    currentDetail,
    detailLoading,
    detailFailed,
    retryDetail,
    activeCollapse,
    exporting,
    formatJson,
    formatIpAddress,
    getMethodTagType,
    getRequestKindTagType,
    getExecutionTimeScopeTagType,
    getResponseStatusTagType,
    formatExecutionTimeDisplay,
    handleSortChange,
    handleSearch,
    handleReset: resetRequestLogPage,
    getList,
    openDetailDrawer,
    openMaskConfigDialog,
    exportCsv,
} = useRequestLogPage({ mode })
if (isSelfMode.value) queryWhere.scope = AuditScope.regular

const handleReset = async () => {
    await resetRequestLogPage()
    queryWhere.scope = isSelfMode.value ? AuditScope.regular : null
}
const activeDetailTab = ref<TabPaneName>('request')
const requestDataFields = [
    { key: 'request_headers', label: 'log.request.requestHeaders' },
    { key: 'request_query', label: 'log.request.requestQuery' },
    { key: 'request_body', label: 'log.request.requestBody' },
] as const
const detailMetrics = computed(() => {
    if (!currentDetail.value) return []
    const items = [{ label: t('log.request.duration'), value: formatExecutionTimeDisplay(currentDetail.value) }]
    if (adminDetail.value) {
        items.push({ label: t('log.request.httpStatus'), value: String(adminDetail.value.response_status ?? '-') })
        items.push({ label: t('log.request.executionTimeScope'), value: adminDetail.value.execution_time_scope ? getExecutionTimeScopeText(adminDetail.value.execution_time_scope) : '-' })
    }
    return items
})
watch([() => currentDetail.value?.id, mode], () => {
    activeDetailTab.value = 'request'
})
const adminDetail = computed(() => (!isSelfMode.value ? (currentDetail.value as RequestLog | null) : null))
const selfDetail = computed(() => (isSelfMode.value ? (currentDetail.value as RequestLogSelfDetail | null) : null))
const unsetChangeText = computed(() => t('log.request.changeUnset'))
// 兼容旧接口对“未设置”占位文案做脱敏后返回的固定结果。
const legacyUnsetContactText = new Map([
    ['手机号', '未设置****'],
    ['Phone number', 'Not**** set'],
    ['邮箱', '未设***'],
    ['Email', 'No***'],
])
const formatSelfChangeValue = (label: string, value?: string) => {
    const text = value?.trim()
    return !text || text === legacyUnsetContactText.get(label) ? unsetChangeText.value : text
}
const selfChangeRows = computed(
    () =>
        selfDetail.value?.change_summary?.items.map((item) => {
            const label = item.label.trim()
            return {
                ...item,
                label: label || t('log.request.changeUnknownField'),
                before: formatSelfChangeValue(label, item.before_text),
                after: formatSelfChangeValue(label, item.after_text),
            }
        }) ?? []
)

onMounted(async () => {
    const initialQuery = parseRequestLogRouteQuery(route.query)
    if (initialQuery.requestId) queryWhere.request_id = initialQuery.requestId
    if (!isSelfMode.value && initialQuery.operatorAccount) queryWhere.operator_account = initialQuery.operatorAccount

    const initialRequests = [getList()]
    if (!isSelfMode.value) initialRequests.push(remoteSearchOperators(''))
    if (initialQuery.detailId && (isSelfMode.value || checkPermission('requestLog:detail'))) {
        initialRequests.push(openDetailDrawer({ id: initialQuery.detailId }))
    }
    await Promise.all(initialRequests)
})

watch(mode, async () => {
    // 同一组件在管理员日志与个人日志路由间复用时，先清掉旧权限域数据再重新查询。
    const version = ++operatorSearchVersion
    logList.value = []
    operatorOptions.value = []
    operatorLoading.value = false
    await handleReset()
    if (version === operatorSearchVersion && !isSelfMode.value) await remoteSearchOperators('')
})

const requestKindValue = computed<number | ''>({
    get: () => queryWhere.request_kind ?? REQUEST_KIND_ALL_VALUE,
    set: (value) => {
        queryWhere.request_kind = value ? (value as RequestKind) : null
    },
})

// 操作人选择器：远程按账号/昵称搜索管理员，选中后以 user id 作为 operator_id 精确筛选。
const operatorOptions = ref<AdminUserOption[]>([])
const operatorLoading = ref(false)
let operatorSearchVersion = 0
onBeforeUnmount(() => {
    operatorSearchVersion++
})
const remoteSearchOperators = async (keyword: string) => {
    if (isSelfMode.value) return
    const version = ++operatorSearchVersion
    operatorLoading.value = true
    try {
        const options = await getAdminUserOptions(keyword)
        if (version === operatorSearchVersion) operatorOptions.value = normalizeArrayData<AdminUserOption>(options)
    } catch (error) {
        if (version !== operatorSearchVersion) return
        Logger.error('搜索操作人失败:', error)
        operatorOptions.value = []
    } finally {
        if (version === operatorSearchVersion) operatorLoading.value = false
    }
}

const executionTimeScopeValue = computed<number | ''>({
    get: () => queryWhere.execution_time_scope ?? EXECUTION_TIME_SCOPE_ALL_VALUE,
    set: (value) => {
        queryWhere.execution_time_scope = value ? (value as ExecutionTimeScope) : null
    },
})

const getRequestKindText = (kind?: RequestKind) => {
    switch (kind) {
        case ProtocolKind.websocket:
            return t('log.request.requestKindWebsocket')
        case ProtocolKind.http:
            return t('log.request.requestKindHttp')
        default:
            return '-'
    }
}

const getExecutionTimeScopeText = (scope?: ExecutionTimeScope) => {
    switch (scope) {
        case TimeScope.request:
            return t('log.request.executionTimeScopeRequest')
        case TimeScope.connection:
            return t('log.request.executionTimeScopeConnection')
        case TimeScope.none:
            return t('log.request.executionTimeScopeNone')
        default:
            return '-'
    }
}

const formatSelfOperationSummary = (row: RequestLog) => {
    const summary = row.change_summary
    if (summary?.has_changes) {
        if (summary.items.length === 1 && summary.omitted_count === 0 && summary.items[0].change_type === ChangeKind.action) {
            return summary.items[0].label
        }
        return t('log.request.changeCount', { count: summary.items.length + summary.omitted_count })
    }
    if (row.method?.toUpperCase() === 'GET') return t('log.request.viewedOperation', { operation: row.operation_name || t('log.request.unknownOperation') })
    return t('log.request.executedWithoutChange', { operation: row.operation_name || t('log.request.unknownOperation') })
}

const tableTitle = computed(() => {
    if (isSelfMode.value) {
        return [
            { prop: 'operation_name', h_label: t('log.request.operationName'), minWidth: 180, overflow: true },
            { prop: 'change_summary', h_label: t('log.request.operationSummary'), minWidth: 360, customRow: true },
            {
                prop: 'operation_status',
                h_label: t('log.request.status'),
                align: 'center',
                width: 120,
                customRow: true,
            },
            { prop: 'self_terminal', virtual: true, h_label: t('log.request.ipTerminal'), minWidth: 200, customRow: true },
            { prop: 'self_tags', virtual: true, h_label: t('log.request.riskAndChange'), align: 'center', width: 160, customRow: true },
            { prop: 'created_at', h_label: t('log.request.createdAt'), align: 'center', width: 180, sortable: 'custom' },
        ] satisfies TableColumn<RequestLog>[]
    }

    return [
        { prop: 'id', align: 'center', h_label: t('common.labels.id'), width: 80, sortable: 'custom' },
        { prop: 'operation_name', h_label: t('log.request.operationName'), minWidth: 150, overflow: true },
        { prop: 'operator_account', h_label: t('log.request.account'), width: 120, overflow: true },
        {
            prop: 'request_kind',
            h_label: t('log.request.requestKind'),
            align: 'center',
            width: 120,
            customRow: true,
            tag: {
                [ProtocolKind.http]: { type: getRequestKindTagType(ProtocolKind.http), text: t('log.request.requestKindHttp') },
                [ProtocolKind.websocket]: { type: getRequestKindTagType(ProtocolKind.websocket), text: t('log.request.requestKindWebsocket') },
            },
        },
        {
            prop: 'method',
            h_label: t('log.request.method'),
            align: 'center',
            width: 100,
            customRow: true,
            tag: {
                GET: { type: 'success', text: 'GET' },
                POST: { type: 'primary', text: 'POST' },
                PUT: { type: 'warning', text: 'PUT' },
                DELETE: { type: 'danger', text: 'DELETE' },
            },
        },
        { prop: 'base_url', h_label: t('log.request.route'), minWidth: 200, overflow: true, copy: true },
        {
            prop: 'operation_status',
            h_label: t('log.request.status'),
            align: 'center',
            width: 100,
            customRow: true,
        },
        {
            prop: 'is_high_risk',
            h_label: t('log.request.highRisk'),
            align: 'center',
            width: 100,
            customRow: true,
            tag: {
                1: { type: 'danger', text: t('common.yes') },
                0: { type: 'info', text: t('common.no') },
            },
        },
        {
            prop: 'response_status',
            h_label: t('log.request.httpStatus'),
            align: 'center',
            width: 120,
            customRow: true,
        },
        { prop: 'execution_time_us', h_label: t('log.request.duration'), align: 'center', width: 220, sortable: 'custom', customRow: true },
        { prop: 'created_at', h_label: t('log.request.createdAt'), align: 'center', width: 160, sortable: 'custom' },
    ] satisfies TableColumn<RequestLog>[]
})
</script>

<style lang="scss" scoped>
.request-endpoint {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-top: 20px;
    padding: 12px 14px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    background: var(--el-fill-color-extra-light);
    code {
        min-width: 0;
        overflow-wrap: anywhere;
        line-height: 1.7;
        font-size: 13px;
    }
    .el-tag {
        flex-shrink: 0;
    }
}
.request-data-tabs {
    margin-top: 20px;
}
.request-data-section {
    margin-bottom: 20px;
    h4 {
        font-size: 13px;
        margin: 0 0 10px;
        font-weight: 500;
    }
}

.request-log-duration {
    display: inline-flex;
    align-items: center;
    gap: var(--xl-space-2);
    justify-content: center;
    flex-wrap: wrap;
}

:deep(.el-form-item) {
    width: 100%;
}
.detail-content {
    min-width: 0;
    min-height: 120px;
}

.self-change-summary {
    margin: 0;
    padding: 0;
    list-style: none;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--xl-radius-md);
    background: var(--el-bg-color);
    color: var(--el-text-color-regular);
    font-size: var(--xl-font-md);
    line-height: 1.6;

    &__row {
        display: grid;
        grid-template-columns: clamp(72px, 22%, 112px) minmax(0, 1fr);
        align-items: baseline;
        gap: var(--xl-space-3);
        padding: var(--xl-space-2) var(--xl-space-3);
        overflow-wrap: anywhere;
    }

    &__row + &__row {
        border-top: 1px solid var(--el-border-color-lighter);
    }

    &__row--action {
        grid-template-columns: minmax(0, 1fr);
    }

    &__label {
        font-weight: 500;
    }

    &__value {
        color: var(--el-text-color-primary);
        font-size: var(--el-font-size-base);
        font-weight: 500;

        &.is-unset {
            color: inherit;
            font-size: inherit;
            font-weight: 400;
        }
    }

    &__note {
        margin: var(--xl-space-2) 0 0;
        color: var(--el-text-color-regular);
        font-size: var(--xl-font-md);
        line-height: 1.6;
    }
}

.self-list-summary {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.self-terminal {
    display: flex;
    flex-direction: column;
    gap: var(--xl-space-1);

    small {
        color: var(--el-text-color-secondary);
    }
}

.self-tags {
    display: flex;
    justify-content: center;
    gap: var(--xl-space-1);
    flex-wrap: wrap;
}
</style>
