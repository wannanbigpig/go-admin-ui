<template>
    <div>
        <PageHeading :title="t(section + '.title')" :description="t(section + '.description')" />
        <xl-pro-table :search-model="query" :search-schema="schema" :columns="columns" :loading="loading" :data="items" :pagination="pagination" @search="search" @reset="handleReset()">
            <template #actions>
                <xl-action-button v-permission="permission + ':create'" :code="permission + ':create'" :text="t(section + '.create')" type="primary" @click="open()" />
            </template>
            <template #operation>
                <el-table-column fixed="right" align="center" width="155" :label="t('common.labels.operation')">
                    <template #default="scope"><xl-action-buttons :buttons="actions" :scope="scope" /></template>
                </el-table-column>
            </template>
        </xl-pro-table>
        <xl-drawer v-if="editing" v-model="editing" :title="t(section + (editId ? '.update' : '.create'))" size="sm" :with-reset="false" :is-submitting="isSubmitting" :on-confirm="save">
            <el-form ref="formRef" :model="fields" :rules="rules" label-position="top" @submit.prevent>
                <el-form-item :label="t(section + '.name')" prop="name"><el-input v-model.trim="fields.name" maxlength="100" /></el-form-item>
                <el-form-item v-if="isSharedTag" :label="t('taxonomy.businessType')" prop="business_type">
                    <el-select v-model.trim="fields.business_type" :disabled="!!editId" filterable allow-create default-first-option>
                        <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
                    </el-select>
                    <small v-if="!editId">{{ t('taxonomy.typeHint') }}</small>
                </el-form-item>
                <el-form-item :label="t('common.labels.status')" prop="status">
                    <el-radio-group v-model="fields.status"
                        ><el-radio-button v-for="item in statuses" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button></el-radio-group
                    >
                </el-form-item>
                <el-form-item :label="t('common.labels.sort')" prop="sort"><el-input-number v-model="fields.sort" :min="0" :max="16777215" :precision="0" /></el-form-item>
            </el-form>
        </xl-drawer>
    </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { listTaxonomy, getTagBusinessTypes, createTaxonomy, updateTaxonomy, deleteTaxonomy, type TaxonomyKind, type TaxonomyEntry, type TaxonomyFields } from '@/api/taxonomy'
import { useListPage } from '@/composables/useListPage'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { validateFormSafely } from '@/modules/shared/form'
import PageHeading from '@/components/pageHeading/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlActionButtons, { type ActionButtonConfig } from '@/components/actionButtons/index.vue'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'

const props = defineProps<{ kind: TaxonomyKind }>()
const { t } = useI18n()
const isSharedTag = props.kind === 'tag'
const { permission, section } = {
    tag: { permission: 'tag', section: 'taxonomy.tag' },
    'article-tag': { permission: 'articleTag', section: 'taxonomy.articleTag' },
    'article-category': { permission: 'articleCategory', section: 'taxonomy.category' },
}[props.kind]
const query = reactive({ page: 1, per_page: 15, keyword: '', status: '' as number | '', ...(isSharedTag ? { business_type: '' } : {}) })
const { items, loading, pagination, getList, handleSearch, handleReset } = useListPage({ query, fetcher: (params) => listTaxonomy(props.kind, params) })
const businessTypes = ref<string[]>(['article'])
function typeLabel(type: string) {
    return type === 'article' ? t('taxonomy.articleType') : type
}
const typeOptions = computed(() => businessTypes.value.map((value) => ({ value, label: typeLabel(value) })))
const statuses = computed(() => [
    { value: 1, label: t('common.status.enabled') },
    { value: 0, label: t('common.status.disabled') },
])
const schema = computed<ProTableSearchSchema>(() => {
    const fields: ProTableSearchSchema = [{ prop: 'keyword', label: t(section + '.name'), type: 'input' }]
    if (isSharedTag) fields.push({ prop: 'business_type', label: t('taxonomy.businessType'), type: 'select', options: typeOptions.value })
    fields.push({ prop: 'status', label: t('common.labels.status'), type: 'select', options: statuses.value })
    return fields
})
const columns = computed<ProTableColumns<TaxonomyEntry>>(() => {
    const cols: ProTableColumns<TaxonomyEntry> = [{ prop: 'name', h_label: t(section + '.name'), minWidth: 150, overflow: true }]
    if (isSharedTag) cols.push({ prop: 'business_type', h_label: t('taxonomy.businessType'), minWidth: 130, overflow: true, formatter: (row) => typeLabel(row.business_type ?? '') })
    cols.push(
        { prop: 'status', h_label: t('common.labels.status'), width: 90, type: 'tag', tag: { 1: { type: 'success', text: statuses.value[0].label }, 0: { type: 'info', text: statuses.value[1].label } } },
        { prop: 'sort', h_label: t('common.labels.sort'), width: 85 },
        { prop: 'updated_at', h_label: t('common.labels.updatedAt'), minWidth: 165 }
    )
    return cols
})
const actions = computed<ActionButtonConfig<TaxonomyEntry>[]>(() => [
    { permission: permission + ':update', text: t('common.actions.edit'), click: open },
    { permission: permission + ':delete', text: t('common.actions.delete'), type: 'danger', click: remove },
])
const editing = ref(false)
const editId = ref<number>()
const formRef = ref<FormInstance>()
const fields = reactive<TaxonomyFields>({ name: '', status: 1, sort: 0 })
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const rules = computed<FormRules>(() => ({
    name: [{ required: true, message: t('taxonomy.requiredName'), trigger: 'blur' }],
    business_type: [{ required: true, pattern: /^[a-z][a-z0-9_]{0,39}$/, message: t('taxonomy.typeRule'), trigger: 'change' }],
    sort: [{ required: true, type: 'number', message: t('taxonomy.requiredSort'), trigger: 'blur' }],
}))

function search(values: Record<string, unknown>) {
    Object.assign(query, values)
    void handleSearch()
}
function open(row?: TaxonomyEntry) {
    editId.value = row?.id
    Object.assign(fields, { name: row?.name ?? '', sort: row?.sort ?? 0, status: row?.status ?? 1, business_type: isSharedTag ? row?.business_type || query.business_type || 'article' : undefined })
    editing.value = true
}
async function refreshDirectory() {
    if (!isSharedTag) return getList()
    await Promise.allSettled([
        getList(),
        getTagBusinessTypes().then(({ types }) => {
            businessTypes.value = types
        }),
    ])
}
async function save() {
    if (!(await validateFormSafely(formRef.value, 'Taxonomy'))) return
    await runWithSubmitLock(async () => {
        const payload: TaxonomyFields = { name: fields.name, status: fields.status, sort: fields.sort }
        if (isSharedTag && !editId.value) payload.business_type = fields.business_type
        if (editId.value) await updateTaxonomy(props.kind, editId.value, payload)
        else await createTaxonomy(props.kind, payload)
        ElMessage.success(t('taxonomy.saved'))
        editing.value = false
        await refreshDirectory()
    })
}
async function remove(row: TaxonomyEntry) {
    try {
        await ElMessageBox.confirm(t('taxonomy.confirmDelete', { name: row.name }), t('common.confirm.title'), { type: 'warning' })
    } catch {
        return
    }
    try {
        await deleteTaxonomy(props.kind, row.id)
        ElMessage.success(t('common.result.deleteSuccess'))
        await refreshDirectory()
    } catch {
        // 统一请求提示会展示在用记录的删除限制。
    }
}
onMounted(refreshDirectory)
</script>
<style scoped>
small {
    color: var(--el-text-color-secondary);
    line-height: 1.5;
}
</style>
