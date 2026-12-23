<template>
    <div>
        <PageHeading :title="t('system.dict.title')" :description="t(`system.dict.tabDescriptions.${activeTab}`)" />
        <el-tabs :model-value="activeTab" class="xl-container xl-tabs xl-m-bottom-16" @update:model-value="setActiveTab">
            <el-tab-pane :label="t('system.dict.typeTab')" name="type" lazy>
                <xl-pro-table
                    :search-model="typeQuery"
                    :columns="typeColumns"
                    :loading="typeLoading"
                    :data="typeList"
                    :pagination="typePagination"
                    :search-max-show="3"
                    @search="onTypeSearch"
                    @reset="handleTypeReset"
                    @sort-change="handleTypeSortChange"
                >
                    <template #actions>
                        <xl-action-button v-permission="'sysDict:add'" code="sysDict:add" type="primary" :show-icon="false" @click="openCreateDrawer" />
                    </template>
                    <template #operation>
                        <!-- @vue-generic {DictType} -->
                        <xl-action-column :width="150" :buttons="typeActionButtons" />
                    </template>
                </xl-pro-table>
            </el-tab-pane>
            <el-tab-pane :label="t('system.dict.itemTab')" name="item" lazy>
                <xl-pro-table
                    :search-model="itemQuery"
                    :columns="itemColumns"
                    :loading="itemLoading"
                    :data="itemList"
                    :pagination="itemPagination"
                    :search-max-show="4"
                    @search="handleItemSearch"
                    @reset="handleItemSearch"
                    @sort-change="handleItemSortChange"
                >
                    <template #search>
                        <el-form class="xl-search-form" :model="itemQuery" @submit.prevent="handleItemSearch">
                            <el-row id="itemSearchForm" :gutter="20">
                                <el-col :span="6">
                                    <el-form-item :label="t('system.dict.typeCode')" prop="type_code">
                                        <el-select v-model="selectedTypeCode" filterable clearable :placeholder="t('system.dict.typeCodePlaceholder')">
                                            <el-option v-for="type in typeOptions" :key="type.type_code" :label="`${type.type_name} (${type.type_code})`" :value="type.type_code" />
                                        </el-select>
                                    </el-form-item>
                                </el-col>
                                <el-col :span="5">
                                    <el-form-item :label="t('system.dict.itemLabel')" prop="label">
                                        <el-input v-model.trim="itemQuery.label" :placeholder="t('system.dict.itemLabelPlaceholder')" clearable />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="5">
                                    <el-form-item :label="t('system.dict.itemValue')" prop="value">
                                        <el-input v-model.trim="itemQuery.value" :placeholder="t('system.dict.itemValuePlaceholder')" clearable />
                                    </el-form-item>
                                </el-col>
                                <el-col :span="3">
                                    <el-form-item :label="t('common.labels.status')" prop="status">
                                        <el-select v-model="itemQuery.status" clearable :placeholder="t('common.placeholders.selectStatus')">
                                            <el-option v-for="item in commonStatusOptions" :key="item.value" :label="item.label" :value="item.value" />
                                        </el-select>
                                    </el-form-item>
                                </el-col>
                                <div class="xl-search-btn">
                                    <el-button type="primary" native-type="submit" :disabled="itemLoading">{{ t('common.actions.search') }}</el-button>
                                    <el-button native-type="button" :disabled="itemLoading" @click="handleItemReset">{{ t('common.actions.reset') }}</el-button>
                                </div>
                            </el-row>
                        </el-form>
                    </template>
                    <template #actions>
                        <xl-action-button v-permission="'sysDict:add'" code="sysDict:add" type="primary" :show-icon="false" @click="openCreateDrawer" />
                    </template>
                    <template #operation>
                        <!-- @vue-generic {DictItem} -->
                        <xl-action-column :width="150" :buttons="itemActionButtons" />
                    </template>
                </xl-pro-table>
            </el-tab-pane>
        </el-tabs>

        <xl-drawer v-model="showTypeDrawer" :title="typeFormTitle" :formRef="typeFormRef" :onConfirm="submitTypeForm" :isSubmitting="typeSubmitting" size="md">
            <el-form ref="typeFormRef" :model="typeFormData" :rules="typeFormRules" label-position="top">
                <el-form-item :label="t('system.dict.typeCode')" prop="type_code">
                    <el-input v-model.trim="typeFormData.type_code" :disabled="typeEditMode" />
                </el-form-item>
                <el-form-item :label="t('system.dict.typeName')" prop="type_name_i18n">
                    <xl-i18n-input v-model="typeFormData.type_name_i18n" show-tip />
                </el-form-item>
                <el-row :gutter="16">
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.status')" prop="status">
                            <el-switch :model-value="typeFormData.status" :active-value="1" :inactive-value="0" @update:model-value="setFlag(typeFormData, 'status', $event)" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.sort')" prop="sort">
                            <el-input-number v-model="typeFormData.sort" :min="0" :max="4294967295" :precision="0" :step="10" style="width: 100%" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-form-item :label="t('common.labels.description')" prop="remark">
                    <el-input v-model.trim="typeFormData.remark" type="textarea" :rows="3" maxlength="255" show-word-limit />
                </el-form-item>
            </el-form>
        </xl-drawer>

        <xl-drawer v-model="showItemDrawer" :title="itemFormTitle" :formRef="itemFormRef" :onConfirm="submitItemForm" :isSubmitting="itemSubmitting" size="md">
            <el-form ref="itemFormRef" :model="itemFormData" :rules="itemFormRules" label-position="top">
                <el-form-item :label="t('system.dict.typeCode')" prop="type_code">
                    <el-select v-model="itemFormData.type_code" filterable @change="itemFormData.value = ''">
                        <el-option v-for="type in typeOptions" :key="type.type_code" :label="`${type.type_name} (${type.type_code})`" :value="type.type_code" />
                    </el-select>
                </el-form-item>
                <el-form-item :label="t('system.dict.itemLabel')" prop="label_i18n">
                    <xl-i18n-input v-model="itemFormData.label_i18n" show-tip />
                </el-form-item>
                <el-row :gutter="16">
                    <el-col :span="12">
                        <el-form-item :label="t('system.dict.itemValue')" prop="value">
                            <el-input-number
                                v-if="isNumericDictionary(itemFormData.type_code)"
                                style="width: 100%"
                                :model-value="typeof itemFormData.value === 'number' ? itemFormData.value : undefined"
                                :min="0"
                                :max="255"
                                :precision="0"
                                @update:model-value="itemFormData.value = $event ?? ''"
                            />
                            <el-input v-else v-model.trim="itemFormData.value" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('system.dict.tagType')" prop="tag_type">
                            <el-input v-model.trim="itemFormData.tag_type" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="16">
                    <el-col :span="12">
                        <el-form-item :label="t('system.dict.color')" prop="color">
                            <el-input v-model.trim="itemFormData.color" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('system.dict.default')" prop="is_default">
                            <el-switch :model-value="itemFormData.is_default" :active-value="1" :inactive-value="0" @update:model-value="setFlag(itemFormData, 'is_default', $event)" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="16">
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.status')" prop="status">
                            <el-switch :model-value="itemFormData.status" :active-value="1" :inactive-value="0" @update:model-value="setFlag(itemFormData, 'status', $event)" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.sort')" prop="sort">
                            <el-input-number v-model="itemFormData.sort" :min="0" :max="4294967295" :precision="0" :step="10" style="width: 100%" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-form-item :label="t('common.labels.description')" prop="remark">
                    <el-input v-model.trim="itemFormData.remark" type="textarea" :rows="3" maxlength="255" show-word-limit />
                </el-form-item>
            </el-form>
        </xl-drawer>
    </div>
</template>

<script setup lang="ts">
import { useDialogSession } from '@/composables/useDialogSession'
import PageHeading from '@/components/pageHeading/index.vue'
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type FormInstance, type TabPaneName } from 'element-plus'
import xlProTable from '@/components/proTable/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlI18nInput from '@/components/i18nInput/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import { useI18n } from 'vue-i18n'
import { emptyListPage, useListPage } from '@/composables/useListPage'
import { usePermission } from '@/composables/usePermission'
import { invalidateDictOptionsCache, useDictOptions } from '@/composables/useDictOptions'
import { validateFormSafely } from '@/modules/shared/form'
import { createLocaleTextMap, createDictTypeQuery, createDictItemQuery } from '@/modules/system/model'
import { SYSTEM_DICT_TYPES, isNumericDictionary, commonStatusFallbackOptions, toCommonStatusOptions, yesNoFallbackOptions } from '@/modules/system/dictOptions'
import { fetchDictTypeList, fetchDictTypeDetail, addDictType, modifyDictType, removeDictType, fetchDictItemList, addDictItem, modifyDictItem, removeDictItem } from '@/modules/system/service'
import { mergeI18nField } from '@/modules/shared/i18n'
import type { DictType, DictItem, DictTypePayload, DictItemPayload } from '@/types/system'
import type { ProTableColumns } from '@/components/proTable/types'
import { Logger } from '@/utils/logger'
import { CONFIRM_DIALOG_TITLE } from '@/constants/messages'

const { t, locale } = useI18n()
const { getButtonInfoFull } = usePermission()

const updateButtonInfo = getButtonInfoFull('sysDict:update')
const deleteButtonInfo = getButtonInfoFull('sysDict:delete')
const { options: statusDict, tagMap: commonStatusTagMap, load: loadCommonStatusOptions } = useDictOptions(SYSTEM_DICT_TYPES.commonStatus, commonStatusFallbackOptions)
const commonStatusOptions = computed(() => toCommonStatusOptions(statusDict.value))
const { tagMap: yesNoTagMap, load: loadYesNoOptions } = useDictOptions(SYSTEM_DICT_TYPES.yesNo, yesNoFallbackOptions)

const onTypeSearch = (model: Partial<typeof typeQuery>) => {
    Object.assign(typeQuery, model)
    handleTypeSearch()
}

const activeTab = ref<'type' | 'item'>('type')
const setActiveTab = (value: TabPaneName) => {
    if (value === 'type' || value === 'item') activeTab.value = value
}
const selectedTypeCode = ref('')

const typeQuery = reactive(createDictTypeQuery())
const itemQuery = reactive(createDictItemQuery(''))

const {
    handleReset: handleTypeReset,
    loading: typeLoading,
    items: typeList,
    pagination: typePagination,
    getList: getTypeList,
    handleSearch: handleTypeSearch,
    handleSortChange: handleTypeSortChange,
} = useListPage<DictType, typeof typeQuery>({
    query: typeQuery,
    sortFields: ['id', 'type_code', 'sort', 'updated_at'],
    fetcher: (params) => fetchDictTypeList(params),
})

const {
    loading: itemLoading,
    items: itemList,
    pagination: itemPagination,
    handleSearch: handleItemSearch,
    handleSortChange: handleItemSortChange,
} = useListPage<DictItem, typeof itemQuery>({
    query: itemQuery,
    sortFields: ['id', 'value', 'sort', 'updated_at'],
    transformParams: (query) => ({
        ...query,
        type_code: selectedTypeCode.value || query.type_code,
    }),
    fetcher: async (params) => {
        if (!params.type_code) {
            return emptyListPage(params)
        }
        return fetchDictItemList(params)
    },
})

const typeOptions = ref<DictType[]>([])
const loadTypeOptions = async () => {
    try {
        const options: DictType[] = []
        let page = 1
        let total = 0
        do {
            const result = await fetchDictTypeList({ page, per_page: 200 })
            options.push(...result.list)
            total = result.total
            if (!result.list.length) break
            page += 1
        } while (options.length < total)
        typeOptions.value = options
        syncSelectedTypeCode()
    } catch (error) {
        Logger.error('获取字典类型选项失败:', error)
    }
}

const syncSelectedTypeCode = () => {
    const list = typeOptions.value
    if (selectedTypeCode.value && list.some((item) => item.type_code === selectedTypeCode.value)) {
        itemQuery.type_code = selectedTypeCode.value
        return
    }
    const nextTypeCode = list[0]?.type_code || ''
    selectedTypeCode.value = nextTypeCode
    itemQuery.type_code = nextTypeCode
}

watch(
    () => typeOptions.value,
    () => {
        syncSelectedTypeCode()
    }
)

watch(selectedTypeCode, async (value) => {
    itemQuery.type_code = value || ''
    if (activeTab.value === 'item') {
        await handleItemSearch()
    }
})

watch(activeTab, async (tab) => {
    if (tab === 'item') {
        if (typeOptions.value.length === 0) {
            await loadTypeOptions()
        }
        syncSelectedTypeCode()
        await handleItemSearch()
    }
})

const handleItemReset = async () => {
    // 避免直接赋值 null 破坏响应式属性类型定义，改用 undefined 并且让其安全的重置
    itemQuery.label = undefined
    itemQuery.value = undefined
    itemQuery.status = undefined
    await handleItemSearch()
}

const showTypeDrawer = ref(false)
const typeSubmitting = ref(false)
const typeFormRef = ref<FormInstance>()
const currentTypeId = ref<number | string | null>(null)
const typeFormData = reactive<DictTypePayload>({
    type_code: '',
    type_name_i18n: createLocaleTextMap(),
    status: 1,
    sort: 0,
    remark: '',
})

const typeEditMode = computed(() => currentTypeId.value !== null)
const typeFormTitle = computed(() => (typeEditMode.value ? t('system.dict.editTypeTitle') : t('system.dict.addTypeTitle')))
const typeFormRules = computed(() => ({
    type_code: [{ required: true, message: t('system.dict.form.typeCodeRequired'), trigger: 'blur' }],
    type_name_i18n: [
        {
            validator: (_rule: unknown, _value: unknown, callback: (error?: Error) => void) => {
                const hasName = Object.values(typeFormData.type_name_i18n).some((value) => String(value || '').trim() !== '')
                if (!hasName) {
                    callback(new Error(t('system.dict.form.typeNameRequired')))
                    return
                }
                callback()
            },
            trigger: 'blur',
        },
    ],
}))

const showItemDrawer = ref(false)
const captureItemSession = useDialogSession(showItemDrawer)
const itemSubmitting = ref(false)
const itemFormRef = ref<FormInstance>()
const currentItemId = ref<number | string | null>(null)
const itemFormData = reactive<DictItemPayload>({
    type_code: '',
    label_i18n: createLocaleTextMap(),
    value: '',
    color: '',
    tag_type: '',
    is_default: 0,
    status: 1,
    sort: 0,
    remark: '',
})

const setFlag = <K extends 'status' | 'is_default'>(form: Partial<Record<K, number>>, key: K, value: unknown) => {
    if (value === 0 || value === 1) form[key] = value
}
const itemEditMode = computed(() => currentItemId.value !== null)
const itemFormTitle = computed(() => (itemEditMode.value ? t('system.dict.editItemTitle') : t('system.dict.addItemTitle')))
const itemFormRules = computed(() => ({
    type_code: [{ required: true, message: t('system.dict.form.typeCodeRequired'), trigger: 'change' }],
    value: [{ required: true, message: t('system.dict.form.itemValueRequired'), trigger: 'blur' }],
    label_i18n: [
        {
            validator: (_rule: unknown, _value: unknown, callback: (error?: Error) => void) => {
                const hasName = Object.values(itemFormData.label_i18n).some((value) => String(value || '').trim() !== '')
                if (!hasName) {
                    callback(new Error(t('system.dict.form.itemLabelRequired')))
                    return
                }
                callback()
            },
            trigger: 'blur',
        },
    ],
}))

let detailRequest = 0
watch(
    showTypeDrawer,
    (opened) => {
        if (!opened) {
            detailRequest++
        }
    },
    { flush: 'sync' }
)

const resetTypeForm = () => {
    detailRequest++
    currentTypeId.value = null
    Object.assign(typeFormData, {
        type_code: '',
        type_name_i18n: createLocaleTextMap(),
        status: 1,
        sort: 0,
        remark: '',
    })
    nextTick(() => {
        typeFormRef.value?.clearValidate()
    })
}

const resetItemForm = () => {
    currentItemId.value = null
    Object.assign(itemFormData, {
        type_code: selectedTypeCode.value || '',
        label_i18n: createLocaleTextMap(),
        value: '',
        color: '',
        tag_type: '',
        is_default: 0,
        status: 1,
        sort: 0,
        remark: '',
    })
    nextTick(() => {
        itemFormRef.value?.clearValidate()
    })
}

const openCreateDrawer = async () => {
    if (activeTab.value === 'type') {
        resetTypeForm()
        showTypeDrawer.value = true
        await nextTick()
        typeFormRef.value?.setInitialValues(typeFormData)
        return
    }
    resetItemForm()
    showItemDrawer.value = true
    await nextTick()
    itemFormRef.value?.setInitialValues(itemFormData)
}

const openEditTypeDrawer = async (row: DictType) => {
    resetTypeForm()
    const request = detailRequest
    try {
        const detail = await fetchDictTypeDetail(row.id)
        if (request !== detailRequest || String(detail.id) !== String(row.id)) return
        currentTypeId.value = row.id
        Object.assign(typeFormData, {
            type_code: detail.type_code || '',
            type_name_i18n: mergeI18nField({ type_name: detail.type_name, type_name_i18n: detail.type_name_i18n }, 'type_name_i18n', undefined, locale.value),
            status: Number(detail.status ?? 1),
            sort: Number(detail.sort ?? 0),
            remark: detail.remark || '',
        })
        showTypeDrawer.value = true
        await nextTick()
        typeFormRef.value?.setInitialValues(typeFormData)
    } catch (error) {
        Logger.error('获取字典类型详情失败:', error)
    }
}

const openEditItemDrawer = async (row: DictItem) => {
    resetItemForm()
    currentItemId.value = row.id
    Object.assign(itemFormData, {
        type_code: row.type_code,
        label_i18n: mergeI18nField({ label: row.label, label_i18n: row.label_i18n }, 'label_i18n', undefined, locale.value),
        value: row.value ?? '',
        color: row.color || '',
        tag_type: row.tag_type || '',
        is_default: Number(row.is_default || 0),
        status: Number(row.status ?? 1),
        sort: Number(row.sort ?? 0),
        remark: row.remark || '',
    })
    showItemDrawer.value = true
    await nextTick()
    itemFormRef.value?.setInitialValues(itemFormData)
}

const submitTypeForm = async () => {
    if (typeSubmitting.value) return
    const request = detailRequest
    const valid = await validateFormSafely(typeFormRef.value, 'dict-type-form')
    if (!valid || request !== detailRequest || typeSubmitting.value) return

    const payload = {
        type_name_i18n: typeFormData.type_name_i18n,
        status: typeFormData.status,
        sort: typeFormData.sort,
        remark: typeFormData.remark,
    }

    typeSubmitting.value = true
    try {
        if (typeEditMode.value && currentTypeId.value !== null) {
            await modifyDictType({ id: currentTypeId.value, ...payload })
            ElMessage.success(t('common.result.editSuccess'))
        } else {
            await addDictType({ type_code: typeFormData.type_code, ...payload })
            ElMessage.success(t('common.result.addSuccess'))
        }
        invalidateDictOptionsCache()
        if (request === detailRequest) showTypeDrawer.value = false
        await Promise.all([getTypeList(), loadTypeOptions()])
    } catch (error) {
        Logger.error('提交字典类型失败:', error)
    } finally {
        typeSubmitting.value = false
    }
}

const submitItemForm = async () => {
    const isCurrent = captureItemSession()
    if (itemSubmitting.value) return
    const valid = await validateFormSafely(itemFormRef.value, 'dict-item-form')
    if (!valid || !isCurrent() || itemSubmitting.value) return

    const payload = {
        type_code: itemFormData.type_code,
        label_i18n: itemFormData.label_i18n,
        value: itemFormData.value,
        color: itemFormData.color,
        tag_type: itemFormData.tag_type,
        is_default: itemFormData.is_default,
        status: itemFormData.status,
        sort: itemFormData.sort,
        remark: itemFormData.remark,
    }

    itemSubmitting.value = true
    try {
        if (itemEditMode.value && currentItemId.value !== null) {
            await modifyDictItem({ id: currentItemId.value, ...payload })
            ElMessage.success(t('common.result.editSuccess'))
        } else {
            await addDictItem(payload)
            ElMessage.success(t('common.result.addSuccess'))
        }
        invalidateDictOptionsCache()
        if (isCurrent()) showItemDrawer.value = false
        await handleItemSearch()
    } catch (error) {
        Logger.error('提交字典项失败:', error)
    } finally {
        itemSubmitting.value = false
    }
}

const handleDeleteType = async (row: DictType) => {
    try {
        await ElMessageBox.confirm(t('system.dict.deleteTypeConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
        await removeDictType(row.id)
        invalidateDictOptionsCache()
        ElMessage.success(t('common.result.deleteSuccess'))
        await Promise.all([getTypeList(), loadTypeOptions()])
        syncSelectedTypeCode()
        await handleItemSearch()
    } catch (error) {
        if (error !== 'cancel' && error !== 'close') {
            Logger.error('删除字典类型失败:', error)
        }
    }
}

const handleDeleteItem = async (row: DictItem) => {
    try {
        await ElMessageBox.confirm(t('system.dict.deleteItemConfirm'), t(CONFIRM_DIALOG_TITLE), { type: 'warning' })
        await removeDictItem(row.id)
        invalidateDictOptionsCache(row.type_code)
        ElMessage.success(t('common.result.deleteSuccess'))
        await handleItemSearch()
    } catch (error) {
        if (error !== 'cancel' && error !== 'close') {
            Logger.error('删除字典项失败:', error)
        }
    }
}

const typeActionButtons = computed(() => [
    {
        permission: 'sysDict:update',
        buttonInfo: updateButtonInfo || undefined,
        showIcon: false,
        click: (row: DictType) => openEditTypeDrawer(row),
    },
    {
        permission: 'sysDict:delete',
        buttonInfo: deleteButtonInfo || undefined,
        showIcon: false,
        click: (row: DictType) => handleDeleteType(row),
    },
])

const itemActionButtons = computed(() => [
    {
        permission: 'sysDict:update',
        buttonInfo: updateButtonInfo || undefined,
        showIcon: false,
        click: (row: DictItem) => openEditItemDrawer(row),
    },
    {
        permission: 'sysDict:delete',
        buttonInfo: deleteButtonInfo || undefined,
        showIcon: false,
        click: (row: DictItem) => handleDeleteItem(row),
    },
])

const typeColumns = computed<ProTableColumns<DictType, typeof typeQuery>>(() => [
    { prop: 'id', sortable: 'custom', h_label: t('common.labels.id'), width: 80, align: 'center' },
    {
        prop: 'type_code',
        sortable: 'custom',
        h_label: t('system.dict.typeCode'),
        label: t('system.dict.typeCode'),
        minWidth: 160,
        overflow: true,
        search: { type: 'input', placeholder: t('system.dict.typeCodePlaceholder'), span: 5 },
    },
    {
        prop: 'type_name',
        h_label: t('system.dict.typeName'),
        label: t('system.dict.typeName'),
        minWidth: 160,
        overflow: true,
        search: { type: 'input', placeholder: t('system.dict.typeNamePlaceholder'), span: 5 },
    },
    {
        prop: 'status',
        h_label: t('common.labels.status'),
        label: t('common.labels.status'),
        width: 100,
        align: 'center',
        type: 'tag',
        tag: commonStatusTagMap.value,
        search: { type: 'select', placeholder: t('common.placeholders.selectStatus'), options: commonStatusOptions.value, span: 4 },
    },
    { prop: 'sort', sortable: 'custom', h_label: t('common.labels.sort'), width: 80, align: 'center' },
    { prop: 'updated_at', sortable: 'custom', h_label: t('common.labels.updatedAt'), width: 160, align: 'center' },
])

const itemColumns = computed<ProTableColumns<DictItem, typeof itemQuery>>(() => [
    { prop: 'id', sortable: 'custom', h_label: t('common.labels.id'), width: 80, align: 'center' },
    { prop: 'label', h_label: t('system.dict.itemLabel'), minWidth: 160, overflow: true },
    { prop: 'value', sortable: 'custom', h_label: t('system.dict.itemValue'), minWidth: 120, overflow: true },
    { prop: 'color', h_label: t('system.dict.color'), width: 120 },
    { prop: 'tag_type', h_label: t('system.dict.tagType'), width: 120 },
    {
        prop: 'is_default',
        h_label: t('system.dict.default'),
        width: 90,
        align: 'center',
        type: 'tag',
        tag: yesNoTagMap.value,
    },
    {
        prop: 'status',
        h_label: t('common.labels.status'),
        width: 100,
        align: 'center',
        type: 'tag',
        tag: commonStatusTagMap.value,
    },
    { prop: 'sort', sortable: 'custom', h_label: t('common.labels.sort'), width: 80, align: 'center' },
    { prop: 'updated_at', sortable: 'custom', h_label: t('common.labels.updatedAt'), width: 160, align: 'center' },
])

onMounted(async () => {
    await Promise.all([loadCommonStatusOptions(), loadYesNoOptions(), getTypeList(), loadTypeOptions()])
    if (selectedTypeCode.value) {
        await handleItemSearch()
    }
})
</script>

<style scoped lang="scss">
:deep(.el-form-item) {
    width: 100%;
}
</style>
