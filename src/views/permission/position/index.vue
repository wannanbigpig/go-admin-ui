<template>
    <div>
        <PageHeading :title="t('permission.position.title')" :description="t('permission.position.description')" />
        <xl-pro-table :search-model="query" :search-schema="searchSchema" :columns="columns" :loading="loading" :data="items" :pagination="pagination" @search="search" @reset="handleReset()">
            <template #actions>
                <xl-action-button v-permission="'position:add'" code="position:add" :text="t('permission.position.add')" type="primary" :show-icon="false" @click="open('create')" />
            </template>
            <template #operation>
                <el-table-column width="180" :label="t('common.labels.operation')" fixed="right" align="center">
                    <template #default="scope"><xl-action-buttons :buttons="actions" :scope="scope" /></template>
                </el-table-column>
            </template>
        </xl-pro-table>
        <PositionDrawer v-if="panel" :mode="panel.mode" :id="panel.id" @close="panel = null" @saved="getList()" />
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import PageHeading from '@/components/pageHeading/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'
import xlActionButton from '@/components/actionButton/index.vue'
import xlActionButtons, { type ActionButtonConfig } from '@/components/actionButtons/index.vue'
import { getPositions, deletePosition, type Position } from '@/api/position'
import { useListPage } from '@/composables/useListPage'
import { useAuthStore } from '@/stores/auth'
import PositionDrawer, { type PositionMode } from '../components/PositionDrawer.vue'

const { t } = useI18n()
const auth = useAuthStore()
const query = reactive({ page: 1, per_page: 15, keyword: '', status: undefined as number | undefined })
const { items, loading, pagination, getList, handleSearch, handleReset } = useListPage({ query, fetcher: getPositions })
const panel = ref<{ mode: PositionMode; id?: number } | null>(null)

function open(mode: PositionMode, id?: number) {
    panel.value = { mode, id }
}

function search(values: Record<string, unknown>) {
    Object.assign(query, values)
    handleSearch()
}

async function remove(row: Position) {
    try {
        await ElMessageBox.confirm(t('permission.position.confirmDelete', { name: row.name }), t('common.confirm.title'), { type: 'warning' })
    } catch {
        return
    }
    await deletePosition(row.id)
    ElMessage.success(t('common.result.deleteSuccess'))
    await getList()
}

const statusOptions = computed(() => [
    { label: t('common.status.enabled'), value: 1 },
    { label: t('common.status.disabled'), value: 0 },
])
const searchSchema = computed<ProTableSearchSchema>(() => [
    { prop: 'keyword', label: t('permission.position.keyword'), type: 'input' },
    { prop: 'status', label: t('common.labels.status'), type: 'select', options: statusOptions.value },
])
const columns = computed<ProTableColumns<Position>>(() => [
    { prop: 'name', h_label: t('permission.position.name'), minWidth: 150 },
    { prop: 'code', h_label: t('permission.position.code'), minWidth: 145 },
    { prop: 'status', h_label: t('common.labels.status'), width: 90, type: 'tag', tag: { 1: { type: 'success', text: statusOptions.value[0].label }, 0: { type: 'info', text: statusOptions.value[1].label } } },
    { prop: 'sort', h_label: t('common.labels.sort'), width: 85 },
    { prop: 'remark', h_label: t('permission.position.remark'), minWidth: 145, overflow: true },
])
const actions = computed<ActionButtonConfig<Position>[]>(() => [
    { permission: null, text: t('common.actions.detail'), click: (row) => open('detail', row.id) },
    { permission: 'position:edit', text: t('common.actions.edit'), click: (row) => open('edit', row.id) },
    {
        permission: 'position:bindRole',
        text: t('permission.position.bindRoles'),
        disabled: Number(auth.userInfo.is_super_admin) !== 1,
        tooltip: Number(auth.userInfo.is_super_admin) !== 1 ? t('permission.position.superRoles') : '',
        click: (row) => open('roles', row.id),
    },
    { permission: 'position:delete', text: t('common.actions.delete'), click: remove },
])
onMounted(getList)
</script>
