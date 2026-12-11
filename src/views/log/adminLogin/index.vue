<template>
    <div>
        <PageHeading :title="t('log.login.title')" :description="t('log.login.pageDescription')" />
        <xl-pro-table
            :search-model="searchModel"
            :table-title="tableTitle"
            :search-schema="searchSchema"
            :loading="loading"
            :data="logList"
            :pagination="pagination"
            :search-max-show="4"
            @search="onSearch"
            @reset="onReset"
            @sort-change="handleSortChange"
        >
            <template #td="{ item, val }">
                <el-tag v-if="item.tag" :type="item.tag[val as keyof typeof item.tag]?.type || 'info'">
                    {{ item.tag[val as keyof typeof item.tag]?.text || val }}
                </el-tag>
                <el-tooltip v-else-if="item.copy" trigger="click" effect="customized" :content="t('common.actions.copySuccess')" placement="left">
                    <span @click="copyText(String(val))" class="xl-cursor-pointer"> {{ val }}</span>
                </el-tooltip>
                <span v-else>
                    {{ val }}
                </span>
            </template>
            <template #operation>
                <el-table-column width="100" :label="t('common.labels.operation')" align="center" fixed="right">
                    <template #default="scope">
                        <xl-action-button v-permission="'adminLoginLog:detail'" :button-info="detailButtonInfo" type="primary" link :show-icon="false" @click="openDetailDrawer(scope.row)" />
                    </template>
                </el-table-column>
            </template>
        </xl-pro-table>

        <el-drawer v-model="showDetailDrawer" class="xl-detail-drawer" :title="t('log.login.detailTitle')" direction="rtl" size="var(--xl-drawer-md)" destroy-on-close>
            <div v-loading="detailLoading" :element-loading-text="t('log.login.loadingText')" class="detail-content">
                <template v-if="currentDetail">
                    <DetailHero
                        :title="currentDetail.username || '-'"
                        :subtitle="
                            [currentDetail.type_name || (currentDetail.type === 1 ? t('log.login.loginAction') : currentDetail.type === 2 ? t('log.login.refresh') : ''), currentDetail.created_at]
                                .filter(Boolean)
                                .join(' · ')
                        "
                    >
                        <template #icon>{{ (currentDetail.username || '?').slice(0, 1).toUpperCase() }}</template>
                        <template #status>
                            <el-tag :aria-label="t('log.login.loginStatus')" :type="currentDetail.login_status === 1 ? 'success' : 'danger'">
                                {{ currentDetail.login_status_name || (currentDetail.login_status === 1 ? t('common.status.success') : t('common.status.failed')) }}
                            </el-tag>
                            <el-tag v-if="currentDetail.is_revoked === 1" type="danger" effect="plain">{{ t('log.login.revokedState') }}</el-tag>
                        </template>
                    </DetailHero>
                    <DetailMetrics
                        :items="[
                            { label: t('log.login.durationMs'), value: currentDetail.execution_time ?? '-' },
                            { label: t('log.login.ipAddress'), value: formatIpAddress(currentDetail.ip, currentDetail.ip_location) },
                        ]"
                    />
                    <el-alert
                        v-if="currentDetail.login_status === 0 && currentDetail.login_fail_reason"
                        class="drawer-state-note"
                        type="error"
                        :closable="false"
                        show-icon
                        :title="t('log.login.failReason')"
                        :description="currentDetail.login_fail_reason"
                    />
                    <DetailGrid variant="plain" :columns="1" :title="t('log.login.environment')" class="drawer-section">
                        <DetailItem :label="t('log.login.operationType')">{{
                            currentDetail.type_name || (currentDetail.type === 1 ? t('log.login.loginAction') : currentDetail.type === 2 ? t('log.login.refresh') : '-')
                        }}</DetailItem>
                        <DetailItem v-if="currentDetail.os" :label="t('log.login.os')">{{ currentDetail.os }}</DetailItem>
                        <DetailItem v-if="currentDetail.browser" :label="t('log.login.browser')">{{ currentDetail.browser }}</DetailItem>
                        <DetailItem :label="t('log.login.loginTime')">{{ currentDetail.created_at || '-' }}</DetailItem>
                        <DetailItem v-if="currentDetail.is_revoked === 1 && revokedReason" :label="t('log.login.revokedReason')">{{ revokedReason }}</DetailItem>
                    </DetailGrid>
                    <section v-if="currentDetail.token_hash || currentDetail.refresh_token_hash" class="drawer-section">
                        <h3 class="drawer-section-title">{{ t('log.login.fingerprints') }}</h3>
                        <p class="drawer-section-note">{{ t('log.login.fingerprintHint') }}</p>
                        <DetailGrid variant="plain" :columns="1" class="fingerprint-grid">
                            <DetailItem v-if="currentDetail.token_hash" :label="t('log.login.accessToken')">
                                <CodeValue :value="currentDetail.token_hash" :label="t('log.login.accessToken')" collapsible />
                            </DetailItem>
                            <DetailItem v-if="currentDetail.refresh_token_hash" :label="t('log.login.refreshToken')">
                                <CodeValue :value="currentDetail.refresh_token_hash" :label="t('log.login.refreshToken')" collapsible />
                            </DetailItem>
                        </DetailGrid>
                    </section>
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
import PageHeading from '@/components/pageHeading/index.vue'
import DetailHero from '@/components/detailDrawer/DetailHero.vue'
import DetailMetrics from '@/components/detailDrawer/DetailMetrics.vue'
import CodeValue from '@/components/detailDrawer/CodeValue.vue'
import DetailGrid from '@/components/detailGrid/index.vue'
import DetailItem from '@/components/detailGrid/DetailItem.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import { computed, onMounted, reactive } from 'vue'
import { usePermission } from '@/composables/usePermission'
import { useClipboard } from '@/composables/useClipboard'
import { useAdminLoginLogPage } from '@/modules/log/useAdminLoginLogPage'
import type { ProTableSearchSchema } from '@/components/proTable/types'
import type { TableColumn } from '@/types/common'
import type { LoginLog } from '@/types/log'
import { useI18n } from 'vue-i18n'

const { getButtonInfoFull } = usePermission()
const { copyText } = useClipboard()
const detailButtonInfo = getButtonInfoFull('adminLoginLog:detail')
const { t } = useI18n()

const { loading, logList, pagination, queryWhere, dateRange, showDetailDrawer, currentDetail, detailLoading, formatIpAddress, handleSearch, handleSortChange, handleReset, getList, openDetailDrawer } =
    useAdminLoginLogPage()

const revokedReason = computed(() => {
    const detail = currentDetail.value
    return detail?.revoked_reason || (detail?.revoked_code === 6 ? t('log.login.ownCredentialsChanged') : '')
})

const searchModel = reactive({
    username: '',
    ip: '',
    login_status: '',
    dateRange: [] as string[],
})

const onSearch = (model: Record<string, unknown>) => {
    queryWhere.username = (model.username as string) || null
    queryWhere.ip = (model.ip as string) || null
    queryWhere.login_status = model.login_status !== undefined && model.login_status !== '' ? (model.login_status as number) : null
    if (Array.isArray(model.dateRange) && model.dateRange.length === 2) {
        dateRange.value = model.dateRange as [string, string]
    } else {
        dateRange.value = []
    }
    handleSearch()
}

const onReset = () => {
    dateRange.value = []
    handleReset()
}

onMounted(() => {
    getList()
})

const searchSchema = computed<ProTableSearchSchema>(() => [
    {
        prop: 'username',
        label: t('log.login.username'),
        type: 'input',
        placeholder: t('log.login.inputUsername'),
        span: 4,
    },
    {
        prop: 'ip',
        label: t('log.login.ipAddress'),
        type: 'input',
        placeholder: t('log.login.inputIp'),
        span: 4,
    },
    {
        prop: 'login_status',
        label: t('log.login.loginStatus'),
        type: 'select',
        placeholder: t('log.login.selectStatus'),
        options: [
            { label: t('common.status.success'), value: 1 },
            { label: t('common.status.failed'), value: 0 },
        ],
        span: 4,
    },
    {
        prop: 'dateRange',
        label: t('log.login.loginTime'),
        type: 'daterange',
        span: 8,
    },
])

const tableTitle = computed(
    () =>
        [
            { prop: 'id', sortable: 'custom', align: 'center', h_label: t('common.labels.id'), width: 80 },
            { prop: 'username', sortable: 'custom', h_label: t('log.login.username'), minWidth: 120, overflow: true },
            {
                prop: 'type',
                h_label: t('log.login.type'),
                align: 'center',
                width: 100,
                customRow: true,
                tag: {
                    1: { type: 'primary', text: t('log.login.login') },
                    2: { type: 'info', text: t('log.login.refresh') },
                },
            },
            {
                prop: 'login_status',
                h_label: t('common.labels.status'),
                align: 'center',
                width: 100,
                customRow: true,
                tag: {
                    1: { type: 'success', text: t('common.status.success') },
                    0: { type: 'danger', text: t('common.status.failed') },
                },
            },
            { prop: 'ip', h_label: t('log.login.ipAddress'), minWidth: 130, customRow: true, copy: true },
            { prop: 'os', h_label: t('log.login.os'), width: 120, overflow: true },
            { prop: 'browser', h_label: t('log.login.browser'), width: 120, overflow: true },
            { prop: 'execution_time', sortable: 'custom', h_label: t('log.login.durationMs'), align: 'center', width: 100 },
            {
                prop: 'is_revoked',
                h_label: t('log.login.revoked'),
                align: 'center',
                width: 80,
                customRow: true,
                tag: {
                    0: { type: 'success', text: t('common.no') },
                    1: { type: 'danger', text: t('common.yes') },
                },
            },
            { prop: 'created_at', sortable: 'custom', h_label: t('log.login.time'), align: 'center', width: 160 },
        ] as TableColumn<LoginLog>[]
)
</script>

<style lang="scss" scoped>
:deep(.el-form-item) {
    width: 100%;
}
.detail-content {
    min-width: 0;
}
.fingerprint-grid :deep(.detail-item) {
    grid-template-columns: 136px minmax(0, 1fr);
}
@media (max-width: 480px) {
    .fingerprint-grid :deep(.detail-item) {
        display: block;
    }
    .fingerprint-grid :deep(.detail-item__label) {
        margin-bottom: 8px;
    }
}
</style>
