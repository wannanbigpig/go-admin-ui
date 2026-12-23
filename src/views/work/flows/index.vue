<template>
    <div>
        <PageHeading :title="t('work.flows')" :description="t('work.flowHint')" />
        <xl-pro-table :search-model="query" :search-schema="schema" :columns="columns" :loading="loading" :data="items" :pagination="pagination" @search="search" @reset="handleReset">
            <template #actions><xl-action-button v-permission="'workFlow:save'" code="workFlow:save" type="primary" :text="t('work.newFlow')" @click="selected = 0" /></template>
            <template #operation>
                <!-- @vue-generic {FlowRow} -->
                <el-table-column width="150" align="center" :label="t('common.labels.operation')">
                    <template #default="{ row }">
                        <el-button link type="primary" @click="selected = row.id">{{ t('common.actions.detail') }}</el-button>
                        <el-button v-if="row.is_preset === false" v-permission="'workFlow:delete'" link type="danger" :disabled="deleting" @click="remove(row)">{{ t('common.actions.delete') }}</el-button>
                    </template>
                </el-table-column>
            </template>
        </xl-pro-table>
        <FlowEditor v-if="selected !== null" :key="selected" :id="selected" @close="selected = null" @changed="getList" />
    </div>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeading from '@/components/pageHeading/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import type { ProTableSearchSchema, ProTableColumns } from '@/components/proTable/types'
import { useListPage } from '@/composables/useListPage'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Logger } from '@/utils/logger'
import { deleteFlow, listFlows, type FlowRow } from '@/api/workflow'
import FlowEditor from '../components/FlowEditor.vue'
const { t } = useI18n()
const selected = ref<number | null>(null)
const query = reactive({ keyword: '', page: 1, per_page: 15 })
const { items, pagination, loading, getList, handleSearch, handleReset } = useListPage({ query, fetcher: listFlows })
const schema = computed<ProTableSearchSchema<typeof query>>(() => [{ prop: 'keyword', label: t('work.flowSearch'), type: 'input' }])
const columns = computed<ProTableColumns<FlowRow, typeof query>>(() => [
    { prop: 'name', h_label: t('work.name'), minWidth: 150, overflow: true },
    { prop: 'code', h_label: t('work.code'), minWidth: 125 },
    { prop: 'enabled', h_label: t('common.labels.status'), minWidth: 90, formatter: (r) => t(`work.flowState.${r.enabled ? 'active' : r.published_version_id ? 'inactive' : 'draft'}`) },
    { prop: 'draft', h_label: t('work.nodes'), minWidth: 110, formatter: (r) => (r.draft ? t('work.numberSteps', { n: r.draft.nodes.length }) : '') },
])
const deleting = ref(false)
async function remove(row: FlowRow) {
    if (deleting.value || row.is_preset) return
    deleting.value = true
    try {
        await ElMessageBox.confirm(t('work.deleteFlowConfirm', { name: row.name }), t('common.actions.delete'), { type: 'warning', confirmButtonText: t('common.actions.delete'), confirmButtonClass: 'el-button--danger' })
        await deleteFlow(row)
        ElMessage.success(t('common.result.deleteSuccess'))
        if (items.value.length === 1 && items.value[0].id === row.id && pagination.page > 1) pagination.page--
        await getList()
    } catch (error) {
        if (error !== 'cancel' && error !== 'close') Logger.error('删除流程失败', error)
    } finally {
        deleting.value = false
    }
}
function search(values: Partial<typeof query>) {
    Object.assign(query, values)
    void handleSearch()
}
onMounted(getList)
</script>
