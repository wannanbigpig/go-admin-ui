<template>
    <div>
        <PageHeading :title="t('work.orders')" :description="t('work.orderHint')" />
        <div class="xl-container scopes">
            <el-tabs :model-value="scope" @update:model-value="setScope" @tab-change="handleSearch()">
                <el-tab-pane v-for="s in scopes" :key="s" :name="s" :label="t(`work.scope.${s}`)" />
            </el-tabs>
        </div>
        <xl-pro-table
            class="work-orders-table"
            :search-model="query"
            :search-schema="schema"
            :columns="columns"
            :loading="loading"
            :skeleton="false"
            :data="items"
            :pagination="pagination"
            @search="search"
            @reset="handleReset"
        >
            <template #actions><xl-action-button v-permission="'workOrder:submit'" code="workOrder:submit" :text="t('work.newOrder')" type="primary" @click="panel = { mode: 'create' }" /></template>
            <template #operation>
                <!-- @vue-generic {OrderRow} -->
                <el-table-column width="100" align="center" :label="t('common.labels.operation')">
                    <template #default="{ row }">
                        <el-button type="primary" link :disabled="!row.can_view" :title="row.can_view ? '' : t('work.unavailable')" @click="open(row.id)">{{ t('common.actions.detail') }}</el-button>
                    </template>
                </el-table-column>
            </template>
        </xl-pro-table>
        <OrderReview v-if="panel?.mode === 'detail'" :key="panel.id" :id="panel.id" @close="close" @changed="getList" @revise="(row) => (panel = { mode: 'revise', row })" />
        <OrderApplication v-if="panel?.mode === 'create' || panel?.mode === 'revise'" :existing="panel.mode === 'revise' ? panel.row : undefined" @close="close" @saved="saved" @refresh="getList" />
    </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { TabPaneName } from 'element-plus'
import PageHeading from '@/components/pageHeading/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'
import { usePermission } from '@/composables/usePermission'
import { useListPage } from '@/composables/useListPage'
import { listOrders, orderStatuses, type OrderDetail, type OrderRow, type OrderScope } from '@/api/workOrder'
import OrderReview from '../components/OrderReview.vue'
import OrderApplication from '../components/OrderApplication.vue'
const { t } = useI18n(),
    { checkPermission } = usePermission()
const route = useRoute(),
    router = useRouter()
const scope = ref<OrderScope>(checkPermission('workOrder:list', true) ? 'mine' : 'department')
const scopes = computed<OrderScope[]>(() => [
    ...(checkPermission('workOrder:list', true) ? (['mine', 'pending', 'handled'] as const) : []),
    ...(checkPermission('workOrder:department', true) ? (['department'] as const) : []),
])
function setScope(name: TabPaneName) {
    const selected = scopes.value.find((item) => item === name)
    if (selected !== undefined) scope.value = selected
}
const panel = ref<{ mode: 'detail'; id: number } | { mode: 'create' } | { mode: 'revise'; row: OrderDetail }>()
const query = reactive({ keyword: '', status: undefined as number | undefined, page: 1, per_page: 15 })
const { items, loading, pagination, getList, handleSearch, handleReset } = useListPage({
    query,
    fetcher: (p) => (scopes.value.includes(scope.value) ? listOrders(scope.value, p) : Promise.resolve({ list: [], total: 0 })),
})
const schema = computed<ProTableSearchSchema<typeof query>>(() => [
    { prop: 'keyword', label: t('work.keyword'), type: 'input' },
    { prop: 'status', label: t('common.labels.status'), type: 'select', options: orderStatuses.map((s) => ({ value: s, label: t(`work.orderState.${s}`) })) },
])
const columns = computed<ProTableColumns<OrderRow, typeof query>>(() => [
    { prop: 'id', h_label: t('work.id'), width: 95 },
    { prop: 'title', h_label: t('work.title'), minWidth: 160, overflow: true },
    { prop: 'template_name', h_label: t('work.template'), minWidth: 112 },
    { prop: 'status', h_label: t('common.labels.status'), minWidth: 95, formatter: (r) => (r.blocked ? t('work.blocked') : r.status ? t(`work.orderState.${r.status}`) : '') },
    { prop: 'applicant_name', h_label: t('work.applicant'), minWidth: 100 },
    { prop: 'responsible_name', h_label: t('work.responsible'), minWidth: 120, formatter: (r) => r.responsible_name || (r.responsible_id ? '#' + r.responsible_id : r.applicant_name) },
    { prop: 'dept_name', h_label: t('work.origin'), minWidth: 110 },
    { prop: 'step_name', h_label: t('work.step'), minWidth: 120, formatter: (r) => r.step_name || '—' },
    { prop: 'handling_dept_name', h_label: t('work.handlerDept'), minWidth: 112, formatter: (r) => r.handling_dept_name || '—' },
    { prop: 'assignee_name', h_label: t('work.handler'), minWidth: 98, formatter: (r) => r.assignee_name || (r.status === 1 && !r.blocked ? t('work.awaitClaim') : '—') },
    { prop: 'updated_at', h_label: t('common.labels.updatedAt'), minWidth: 165 },
])
function search(v: Partial<typeof query>) {
    Object.assign(query, v)
    void handleSearch()
}
function open(id: number) {
    panel.value = { mode: 'detail', id }
}
function close() {
    panel.value = undefined
    if (route.query.id) {
        const query = { ...route.query }
        delete query.id
        void router.replace({ query })
    }
}
function saved(id: number) {
    open(id)
    void getList()
}
watch(
    () => [route.path, route.query.id],
    () => {
        if (route.path === '/work/orders' && typeof route.query.id === 'string' && /^[1-9]\d*$/.test(route.query.id)) open(Number(route.query.id))
    },
    { immediate: true }
)
onMounted(getList)
</script>
<style scoped>
.scopes {
    padding: 0 var(--xl-space-5);
    margin-bottom: var(--xl-space-3);
}
.scopes :deep(.el-tabs__header) {
    margin-bottom: 0;
}
.work-orders-table :deep(.el-loading-mask) {
    background-color: transparent;
}
</style>
