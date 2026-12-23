<script setup lang="ts">
import { useDialogSession } from '@/composables/useDialogSession'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules, type RadioGroupProps } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { listAIProviders, createAIProvider, updateAIProvider, deleteAIProvider, setDefaultAIProvider, type AIProtocol, type AIProviderRow } from '@/api/aiProvider'
import PageHeading from '@/components/pageHeading/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import type { ActionButtonConfig } from '@/components/actionButtons/index.vue'
import type { ProTableColumns } from '@/components/proTable/types'
import { useListPage } from '@/composables/useListPage'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { validateFormSafely } from '@/modules/shared/form'

const { t } = useI18n()
const { items, loading, pagination, getList } = useListPage({ query: reactive({ page: 1, per_page: 15 }), fetcher: listAIProviders })
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const editing = ref(false)
const captureSession = useDialogSession(editing)
const current = ref<AIProviderRow>()
const formRef = ref<FormInstance>()
const fields = reactive({ name: '', protocol: 1 as AIProtocol, base_url: '', model: '', api_key: '', enabled: 1 as 0 | 1 })
const columns = computed<ProTableColumns<AIProviderRow>>(() => [
    { prop: 'name', h_label: t('ai.name'), minWidth: 140, overflow: true },
    { prop: 'protocol', h_label: t('ai.protocol'), minWidth: 178, formatter: (row) => row.protocol ? t(`ai.protocols.${row.protocol}`) : '' },
    { prop: 'model', h_label: t('ai.model'), minWidth: 150, overflow: true },
    { prop: 'base_url', h_label: t('ai.endpoint'), minWidth: 180, overflow: true },
    { prop: 'enabled', h_label: t('common.labels.status'), width: 88, type: 'tag', tag: { 1: { text: t('common.status.enabled'), type: 'success' }, 0: { text: t('common.status.disabled'), type: 'info' } } },
    { prop: 'is_default', h_label: t('ai.default'), width: 90, formatter: (row) => (row.is_default ? t('ai.default') : '—') },
])
const actions = computed<ActionButtonConfig<AIProviderRow>[]>(() => [
    { permission: 'aiProvider:update', text: t('common.actions.edit'), click: open },
    { permission: 'aiProvider:setDefault', text: t('ai.setDefault'), visible: (row) => !!row.enabled && !row.is_default, click: makeDefault },
    { permission: 'aiProvider:delete', text: t('common.actions.delete'), type: 'danger', click: remove },
])
const keepExistingKey = computed(() => {
    if (!current.value?.has_api_key) return false
    try {
        return new URL(fields.base_url).origin === new URL(current.value.base_url).origin
    } catch {
        return false
    }
})
const rules = computed<FormRules>(() => ({
    name: [{ required: true, whitespace: true, message: t('ai.requiredName'), trigger: 'blur' }],
    base_url: [{ required: true, pattern: /^https:\/\/.+/i, message: t('ai.requiredEndpoint'), trigger: 'blur' }],
    model: [{ required: true, whitespace: true, message: t('ai.requiredModel'), trigger: 'blur' }],
    api_key: [{ required: !keepExistingKey.value, whitespace: true, message: t('ai.requiredKey'), trigger: 'blur' }],
}))
function updateEnabled(value: RadioGroupProps['modelValue']) {
    if (value === 0 || value === 1) fields.enabled = value
}

function open(row?: AIProviderRow) {
    current.value = row
    Object.assign(fields, { name: row?.name ?? '', protocol: row?.protocol ?? 1, base_url: row?.base_url ?? '', model: row?.model ?? '', api_key: '', enabled: row?.enabled ?? 1 })
    editing.value = true
}
watch(editing, (value) => {
    if (!value) fields.api_key = ''
})

async function save() {
    const isCurrent = captureSession()
    if (!(await validateFormSafely(formRef.value, 'AIProvider')) || !isCurrent()) return
    await runWithSubmitLock(async () => {
        const { api_key, ...config } = fields
        try {
            if (current.value) await updateAIProvider({ ...config, id: current.value.id, ...(api_key ? { api_key } : {}) })
            else await createAIProvider({ ...config, api_key })
        } catch {
            // 请求层已反馈失败，含密钥的请求配置不交给抽屉的通用错误日志。
            return
        }
        if (isCurrent()) editing.value = false
        ElMessage.success(t('ai.saved'))
        await getList()
    })
}
async function makeDefault(row: AIProviderRow) {
    try {
        await setDefaultAIProvider(row.id)
        await getList()
        ElMessage.success(t('ai.defaultSaved'))
    } catch {
        /* 请求层展示失败原因。 */
    }
}
async function remove(row: AIProviderRow) {
    try {
        await ElMessageBox.confirm(t(row.is_default ? 'ai.removeDefault' : 'ai.remove', { name: row.name }), t('common.confirm.title'), { type: 'warning' })
        await deleteAIProvider(row.id)
        await getList()
        ElMessage.success(t('common.result.deleteSuccess'))
    } catch {
        /* 取消或请求层已提示失败。 */
    }
}
onMounted(getList)
</script>

<template>
    <div>
        <PageHeading :title="t('ai.title')" :description="t('ai.providersHint')" />
        <xl-pro-table :columns="columns" :loading="loading" :data="items" :pagination="pagination">
            <template #actions><xl-action-button v-permission="'aiProvider:create'" code="aiProvider:create" :text="t('ai.add')" type="primary" @click="open()" /></template>
            <template #operation>
                <!-- @vue-generic {AIProviderRow} -->
                <xl-action-column :width="185" :buttons="actions" />
            </template>
        </xl-pro-table>
        <xl-drawer v-if="editing" v-model="editing" :title="t(current ? 'ai.edit' : 'ai.add')" size="sm" :with-reset="false" :is-submitting="isSubmitting" :on-confirm="save">
            <el-form ref="formRef" :model="fields" :rules="rules" label-position="top" @submit.prevent>
                <el-form-item :label="t('ai.name')" prop="name"><el-input v-model.trim="fields.name" maxlength="100" /></el-form-item>
                <el-form-item :label="t('ai.protocol')" prop="protocol">
                    <el-select v-model="fields.protocol"><el-option v-for="protocol in [1, 2]" :key="protocol" :label="t(`ai.protocols.${protocol}`)" :value="protocol" /></el-select>
                </el-form-item>
                <el-form-item :label="t('ai.endpoint')" prop="base_url">
                    <el-input v-model.trim="fields.base_url" type="url" maxlength="500" :placeholder="fields.protocol === 1 ? 'https://api.openai.com/v1' : 'https://api.anthropic.com/v1'" />
                </el-form-item>
                <el-form-item :label="t('ai.model')" prop="model"><el-input v-model.trim="fields.model" maxlength="200" /></el-form-item>
                <el-form-item :label="t('ai.key')" prop="api_key">
                    <el-input v-model="fields.api_key" type="password" autocomplete="new-password" maxlength="4096" :placeholder="keepExistingKey ? t('ai.keepKey') : undefined" />
                    <small v-if="current?.has_api_key && !keepExistingKey">{{ t('ai.newOrigin') }}</small>
                </el-form-item>
                <el-form-item :label="t('common.labels.status')">
                    <el-radio-group :model-value="fields.enabled" @update:model-value="updateEnabled"
                        ><el-radio-button :value="1">{{ t('common.status.enabled') }}</el-radio-button
                        ><el-radio-button :value="0">{{ t('common.status.disabled') }}</el-radio-button></el-radio-group
                    >
                </el-form-item>
                <el-alert v-if="current?.is_default && !fields.enabled" :closable="false" type="warning" :title="t('ai.disableDefault')" />
            </el-form>
        </xl-drawer>
    </div>
</template>
