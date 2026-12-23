<template>
    <div>
        <PageHeading v-if="visibleTabs.length" :title="t('system.config.title')" :description="t(`system.config.tabDescriptions.${activeTab}`)" />
        <el-tabs v-if="visibleTabs.length" :model-value="activeTab" class="xl-container xl-tabs xl-m-bottom-16" @update:model-value="setActiveTab">
            <el-tab-pane v-for="tab in visibleTabs" :key="tab.name" :label="tab.label" :name="tab.name" lazy>
                <div v-if="tab.name === 'normal' && checkPermission('sysConfig:list')">
                    <xl-pro-table
                        :search-model="queryWhere"
                        :columns="columns"
                        :loading="loading"
                        :data="configList"
                        :pagination="pagination"
                        :search-max-show="4"
                        @search="onSearch"
                        @reset="handleReset"
                        @sort-change="handleSortChange"
                    >
                        <template #actions>
                            <xl-action-button v-permission="'sysConfig:add'" code="sysConfig:add" type="primary" :show-icon="false" @click="openCreateDrawer" />
                            <xl-action-button v-permission="'sysConfig:refresh'" code="sysConfig:refresh" type="default" :show-icon="false" :loading="refreshing" @click="handleRefreshCache" />
                        </template>
                        <template #operation>
                            <!-- @vue-generic {SystemConfig} -->
                            <xl-action-column :width="140" :buttons="actionButtons" />
                        </template>
                    </xl-pro-table>
                </div>
                <template v-else-if="activeTab === tab.name">
                    <session-config-panel v-if="activeTab === 'session' && checkPermission('sysConfig:list')" />
                    <div v-if="activeTab === 'storage' && checkPermission('storage:config')">
                        <system-storage-config-panel embedded />
                    </div>

                    <div v-if="activeTab === 'sms' && checkPermission('sms:config')">
                        <sms-config-panel />
                    </div>

                    <div v-if="activeTab === 'audit_mask' && checkPermission('requestLog:maskConfig')">
                        <request-log-mask-config-panel embedded />
                    </div>
                </template>
            </el-tab-pane>
        </el-tabs>
        <xl-drawer v-if="checkPermission('sysConfig:list')" v-model="showDrawer" :title="formTitle" :formRef="formRef" :onConfirm="submitForm" :isSubmitting="submitting" size="md">
            <el-form ref="formRef" :model="formData" :rules="formRules" label-position="top">
                <el-form-item :label="t('system.config.key')" prop="config_key">
                    <el-input v-model.trim="formData.config_key" :disabled="isEditMode" />
                </el-form-item>
                <el-form-item :label="t('system.config.name')" prop="config_name_i18n">
                    <xl-i18n-input v-model="formData.config_name_i18n" show-tip />
                </el-form-item>
                <el-row :gutter="16">
                    <el-col :span="12">
                        <el-form-item :label="t('system.config.valueType')" prop="value_type">
                            <el-select v-model="formData.value_type">
                                <el-option v-for="item in valueTypeOptions" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('system.config.groupCode')" prop="group_code">
                            <el-input v-model.trim="formData.group_code" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-form-item :label="t('system.config.value')" prop="config_value">
                    <el-input v-model="formData.config_value" type="textarea" :rows="4" />
                </el-form-item>
                <el-row :gutter="16">
                    <el-col :span="5">
                        <el-form-item :label="t('system.config.sensitive')" prop="is_sensitive">
                            <el-switch :model-value="formData.is_sensitive" :active-value="1" :inactive-value="0" @update:model-value="setFlag('is_sensitive', $event)" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="4">
                        <el-form-item :label="t('common.labels.status')" prop="status">
                            <el-switch :model-value="formData.status" :active-value="1" :inactive-value="0" @update:model-value="setFlag('status', $event)" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="5">
                        <el-form-item :label="t('system.config.visibility')" prop="is_visible">
                            <el-switch :model-value="formData.is_visible" :active-value="1" :inactive-value="0" @update:model-value="setFlag('is_visible', $event)" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="10">
                        <el-form-item :label="t('common.labels.sort')" prop="sort">
                            <el-input-number v-model="formData.sort" :min="0" :max="4294967295" :precision="0" :step="10" controls-position="right" style="width: 100%" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-form-item :label="t('common.labels.description')" prop="remark">
                    <el-input v-model.trim="formData.remark" type="textarea" :rows="3" maxlength="255" show-word-limit />
                </el-form-item>
            </el-form>
        </xl-drawer>
    </div>
</template>

<script setup lang="ts">
import { ConfigType, enumKey } from '@/constants/businessEnums'
import PageHeading from '@/components/pageHeading/index.vue'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type TabPaneName } from 'element-plus'
import xlProTable from '@/components/proTable/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlI18nInput from '@/components/i18nInput/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import SystemStorageConfigPanel from '@/views/system/components/StorageConfigPanel.vue'
import SessionConfigPanel from '@/views/system/components/SessionConfigPanel.vue'
import SmsConfigPanel from '@/views/system/components/SmsConfigPanel.vue'
import RequestLogMaskConfigPanel from '@/views/system/components/RequestLogMaskConfigPanel.vue'
import { useI18n } from 'vue-i18n'
import { useListPage } from '@/composables/useListPage'
import { usePermission } from '@/composables/usePermission'
import { useDictOptions } from '@/composables/useDictOptions'
import { validateFormSafely } from '@/modules/shared/form'
import { createLocaleTextMap, createSystemConfigQuery } from '@/modules/system/model'
import { SYSTEM_DICT_TYPES, commonStatusFallbackOptions, toCommonStatusOptions, yesNoFallbackOptions } from '@/modules/system/dictOptions'
import { fetchSystemConfigList, fetchSystemConfigDetail, addSystemConfig, modifySystemConfig, removeSystemConfig, refreshSystemConfig } from '@/modules/system/service'
import { mergeI18nField } from '@/modules/shared/i18n'
import type { SystemConfig, SystemConfigPayload, CreateSystemConfigPayload } from '@/types/system'
import type { ProTableColumns } from '@/components/proTable/types'
import { Logger } from '@/utils/logger'
import { CONFIRM_DIALOG_TITLE } from '@/constants/messages'
import { useRoute, useRouter } from 'vue-router'

const { t, locale } = useI18n()
const { checkPermission, getButtonInfoFull } = usePermission()
const route = useRoute()
const router = useRouter()

type ConfigTabName = 'normal' | 'session' | 'storage' | 'sms' | 'audit_mask'

const activeTab = ref<ConfigTabName>('normal')
const visibleTabs = computed(() =>
    [
        { name: 'normal' as const, label: t('system.config.tabs.normal'), permission: 'sysConfig:list' },
        { name: 'session' as const, label: t('system.config.tabs.session'), permission: 'sysConfig:list' },
        { name: 'storage' as const, label: t('system.config.tabs.storage'), permission: 'storage:config' },
        { name: 'sms' as const, label: t('system.config.tabs.sms'), permission: 'sms:config' },
        { name: 'audit_mask' as const, label: t('system.config.tabs.auditMask'), permission: 'requestLog:maskConfig' },
    ].filter((tab) => checkPermission(tab.permission))
)
const setActiveTab = (value: TabPaneName) => {
    const tab = visibleTabs.value.find((item) => item.name === value)
    if (tab) activeTab.value = tab.name
}
const updateButtonInfo = getButtonInfoFull('sysConfig:update')
const deleteButtonInfo = getButtonInfoFull('sysConfig:delete')
const { options: commonStatusOptions, tagMap: commonStatusTagMap, load: loadCommonStatusOptions } = useDictOptions(SYSTEM_DICT_TYPES.commonStatus, commonStatusFallbackOptions)
const { tagMap: yesNoTagMap, load: loadYesNoOptions } = useDictOptions(SYSTEM_DICT_TYPES.yesNo, yesNoFallbackOptions)

const valueTypeOptions = [
    { label: 'string', value: ConfigType.string },
    { label: 'number', value: ConfigType.number },
    { label: 'bool', value: ConfigType.bool },
    { label: 'json', value: ConfigType.json },
]

/* eslint-disable prefer-const */
let queryWhere = reactive(createSystemConfigQuery())
/* eslint-enable prefer-const */

const {
    handleReset,
    loading,
    items: configList,
    pagination,
    getList,
    handleSearch,
    handleSortChange,
} = useListPage<SystemConfig, typeof queryWhere>({
    query: queryWhere,
    sortFields: ['id', 'config_key', 'group_code', 'sort', 'updated_at'],
    fetcher: (params) => fetchSystemConfigList(params),
})

const showDrawer = ref(false)
const submitting = ref(false)
const refreshing = ref(false)
const formRef = ref<FormInstance>()
const currentId = ref<number | string | null>(null)

const onSearch = (model: Partial<typeof queryWhere>) => {
    Object.assign(queryWhere, model)
    handleSearch()
}
const formData = reactive<SystemConfigPayload>({
    config_key: '',
    config_name_i18n: createLocaleTextMap(),
    config_value: '',
    value_type: ConfigType.string,
    group_code: '',
    is_sensitive: 0,
    is_visible: 1,
    manage_tab: '',
    status: 1,
    sort: 0,
    remark: '',
})

const setFlag = (key: 'is_sensitive' | 'status' | 'is_visible', value: unknown) => {
    if (value === 0 || value === 1) formData[key] = value
}
const isEditMode = computed(() => currentId.value !== null)
const formTitle = computed(() => (isEditMode.value ? t('system.config.editTitle') : t('system.config.addTitle')))
const isDedicatedManagedConfig = (row: Pick<SystemConfig, 'is_system' | 'manage_tab'>) => Number(row.is_system) === 1 && Boolean(row.manage_tab)

const formRules = computed(() => ({
    config_key: [{ required: true, message: t('system.config.form.keyRequired'), trigger: 'blur' }],
    value_type: [{ required: true, message: t('system.config.form.valueTypeRequired'), trigger: 'change' }],
    config_name_i18n: [
        {
            validator: (_rule: unknown, _value: unknown, callback: (error?: Error) => void) => {
                const hasName = Object.values(formData.config_name_i18n).some((value) => String(value || '').trim() !== '')
                if (!hasName) {
                    callback(new Error(t('system.config.form.nameRequired')))
                    return
                }
                callback()
            },
            trigger: 'blur',
        },
    ],
}))

const buildConfigPayload = (): CreateSystemConfigPayload => ({
    config_key: formData.config_key,
    config_name_i18n: formData.config_name_i18n,
    config_value: formData.config_value,
    value_type: formData.value_type,
    group_code: formData.group_code,
    is_sensitive: formData.is_sensitive,
    is_visible: formData.is_visible,
    manage_tab: formData.manage_tab,
    status: formData.status,
    sort: formData.sort,
    remark: formData.remark,
})

let detailRequest = 0
watch(
    showDrawer,
    (opened) => {
        if (!opened) {
            detailRequest++
        }
    },
    { flush: 'sync' }
)

const resetForm = () => {
    detailRequest++
    currentId.value = null
    Object.assign(formData, {
        config_key: '',
        config_name_i18n: createLocaleTextMap(),
        config_value: '',
        value_type: ConfigType.string as number,
        group_code: '',
        is_sensitive: 0,
        is_visible: 1,
        manage_tab: '',
        status: 1,
        sort: 0,
        remark: '',
    })
    nextTick(() => {
        formRef.value?.clearValidate()
    })
}

const openCreateDrawer = async () => {
    resetForm()
    showDrawer.value = true
    await nextTick()
    formRef.value?.setInitialValues(formData)
}

const openEditDrawer = async (row: SystemConfig) => {
    resetForm()
    const request = detailRequest
    try {
        const detail = await fetchSystemConfigDetail(row.id)
        if (request !== detailRequest || String(detail.id) !== String(row.id)) return
        currentId.value = row.id
        Object.assign(formData, {
            config_key: detail.config_key || '',
            config_name_i18n: mergeI18nField({ config_name: detail.config_name, config_name_i18n: detail.config_name_i18n }, 'config_name_i18n', undefined, locale.value),
            config_value: detail.config_value || '',
            value_type: detail.value_type || ConfigType.string,
            group_code: detail.group_code || '',
            is_sensitive: Number(detail.is_sensitive || 0),
            is_visible: Number(detail.is_visible ?? 1),
            manage_tab: detail.manage_tab || '',
            status: Number(detail.status ?? 1),
            sort: Number(detail.sort ?? 0),
            remark: detail.remark || '',
        })
        showDrawer.value = true
        await nextTick()
        formRef.value?.setInitialValues(formData)
    } catch (error) {
        Logger.error('获取系统参数详情失败:', error)
    }
}

const submitForm = async () => {
    if (submitting.value) return
    const request = detailRequest

    const valid = await validateFormSafely(formRef.value, 'system-config-form')
    if (!valid || request !== detailRequest || submitting.value) return

    const payload = buildConfigPayload()

    submitting.value = true
    try {
        if (isEditMode.value && currentId.value !== null) {
            await modifySystemConfig({ id: currentId.value, ...payload })
            ElMessage.success(t('common.result.editSuccess'))
        } else {
            await addSystemConfig(payload)
            ElMessage.success(t('common.result.addSuccess'))
        }
        if (request === detailRequest) showDrawer.value = false
        await getList()
    } catch (error) {
        Logger.error('提交系统参数失败:', error)
    } finally {
        submitting.value = false
    }
}

const handleDelete = async (row: SystemConfig) => {
    try {
        await ElMessageBox.confirm(t('system.config.deleteConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
        await removeSystemConfig(row.id)
        ElMessage.success(t('common.result.deleteSuccess'))
        await getList()
    } catch (error) {
        if (error === 'cancel' || error === 'close') return
        Logger.error('删除系统参数失败:', error)
    }
}

const handleRefreshCache = async () => {
    if (refreshing.value) return
    refreshing.value = true
    try {
        await refreshSystemConfig()
        ElMessage.success(t('common.result.refreshSuccess'))
        await getList()
    } catch (error) {
        Logger.error('刷新系统参数缓存失败:', error)
    } finally {
        refreshing.value = false
    }
}

const actionButtons = computed(() => [
    {
        permission: 'sysConfig:update',
        buttonInfo: updateButtonInfo || undefined,
        showIcon: false,
        visible: (row: SystemConfig) => row.config_key !== 'auth.session_limits' && !isDedicatedManagedConfig(row),
        click: (row: SystemConfig) => openEditDrawer(row),
    },
    {
        permission: 'sysConfig:delete',
        buttonInfo: deleteButtonInfo || undefined,
        showIcon: false,
        visible: (row: SystemConfig) => Number(row.is_system) !== 1,
        click: (row: SystemConfig) => handleDelete(row),
    },
])

const columns = computed<ProTableColumns<SystemConfig, typeof queryWhere>>(() => [
    { prop: 'id', sortable: 'custom', h_label: t('common.labels.id'), width: 80, align: 'center' },
    {
        prop: 'config_key',
        sortable: 'custom',
        h_label: t('system.config.key'),
        label: t('system.config.key'),
        minWidth: 180,
        overflow: true,
        search: { type: 'input', placeholder: t('system.config.keyPlaceholder'), span: 5 },
    },
    {
        prop: 'config_name',
        h_label: t('system.config.name'),
        label: t('system.config.name'),
        minWidth: 140,
        overflow: true,
        search: { type: 'input', placeholder: t('system.config.namePlaceholder'), span: 5 },
    },
    { prop: 'config_value', h_label: t('system.config.value'), minWidth: 220, overflow: true },
    { prop: 'value_type', formatter: (row: SystemConfig) => enumKey(ConfigType, row.value_type) || '-', h_label: t('system.config.valueType'), width: 100, align: 'center' },
    {
        prop: 'group_code',
        sortable: 'custom',
        h_label: t('system.config.groupCode'),
        label: t('system.config.groupCode'),
        minWidth: 120,
        overflow: true,
        search: { type: 'input', placeholder: t('system.config.groupCodePlaceholder'), span: 5 },
    },
    {
        prop: 'is_sensitive',
        h_label: t('system.config.sensitive'),
        width: 100,
        align: 'center',
        type: 'tag',
        tag: yesNoTagMap.value,
    },
    {
        prop: 'status',
        h_label: t('common.labels.status'),
        label: t('common.labels.status'),
        width: 100,
        align: 'center',
        type: 'tag',
        tag: commonStatusTagMap.value,
        search: {
            type: 'select',
            placeholder: t('common.placeholders.selectStatus'),
            options: toCommonStatusOptions(commonStatusOptions.value),
            span: 5,
        },
    },
    {
        prop: 'is_visible',
        h_label: t('system.config.visibility'),
        label: t('system.config.visibility'),
        width: 100,
        align: 'center',
        type: 'tag',
        tag: { '1': { text: t('system.config.visible'), type: 'success' }, '0': { text: t('system.config.hidden'), type: 'info' } },
        search: {
            type: 'select',
            options: [
                { label: t('system.config.visible'), value: 1 },
                { label: t('system.config.hidden'), value: 0 },
            ],
            span: 5,
        },
    },
    { prop: 'sort', sortable: 'custom', h_label: t('common.labels.sort'), width: 80, align: 'center' },
    { prop: 'updated_at', sortable: 'custom', h_label: t('common.labels.updatedAt'), width: 160, align: 'center' },
])

let normalTabLoaded = false
const loadNormalTab = async () => {
    if (normalTabLoaded || !checkPermission('sysConfig:list')) return
    normalTabLoaded = true
    try {
        await Promise.all([loadCommonStatusOptions(), loadYesNoOptions(), getList()])
    } catch (error) {
        normalTabLoaded = false
        throw error
    }
}

const syncTabQuery = (tab: ConfigTabName) => {
    const nextQuery = { ...route.query }
    if (tab === 'normal') {
        delete nextQuery.tab
    } else {
        nextQuery.tab = tab
    }
    if (String(route.query.tab || '') !== String(nextQuery.tab || '')) {
        router.replace({ path: route.path, query: nextQuery })
    }
}

onMounted(async () => {
    const queryTab = String(route.query.tab || '')
    const requestedTab = visibleTabs.value.find((tab) => tab.name === queryTab)?.name
    const fallbackTab = visibleTabs.value[0]?.name
    if (!fallbackTab) return

    const nextTab = requestedTab || fallbackTab
    if (activeTab.value === nextTab) syncTabQuery(nextTab)
    activeTab.value = nextTab
    if (activeTab.value === 'normal') await loadNormalTab()
})

watch(activeTab, async (tab) => {
    if (tab === 'normal') await loadNormalTab()
    syncTabQuery(tab)
})
</script>
