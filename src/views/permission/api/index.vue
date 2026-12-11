<template>
    <div>
        <PageHeading :title="t('permission.api.title')" :description="t('permission.api.pageDescription')" />
        <xl-pro-table
            :search-model="queryWhere"
            :columns="columns"
            :search-schema="searchSchema"
            :loading="loading"
            :data="permissionList"
            :pagination="pagination"
            :search-max-show="3"
            @search="onSearch"
            @reset="handleReset"
            @sort-change="handleSortChange"
        >
            <template #td="{ item, val }">
                <el-icon v-if="item.icon" :color="item.icon[val as string | number]?.color">
                    <xl-icon :icon="item.icon[val as string | number]?.text" />
                </el-icon>
                <el-tooltip v-else-if="item.copy" trigger="click" effect="customized" :content="t('common.actions.copySuccess')" placement="left">
                    <span @click="copyText(String(val))" class="xl-cursor-pointer"> {{ val }}</span>
                </el-tooltip>
                <span v-else>{{ val }}</span>
            </template>
            <template #operation>
                <el-table-column width="120" :label="t('common.labels.operation')" align="center" fixed="right">
                    <template #default="scope">
                        <xl-action-buttons :buttons="actionButtons" :scope="scope" />
                    </template>
                </el-table-column>
            </template>
        </xl-pro-table>
        <!-- 编辑抽屉 -->
        <xl-drawer v-model="showDrawer" :title="t('permission.api.editTitle')" :formRef="currentRowRef" :onConfirm="editConfirmSubmit" :isSubmitting="isSubmitting">
            <el-form ref="currentRowRef" size="default" :model="currentRow" label-width="auto" :rules="editFormRules" :key="currentIndex">
                <el-form-item label="CODE" for="api-edit-code">
                    <el-input id="api-edit-code" v-model.trim="currentRow.code" disabled></el-input>
                </el-form-item>
                <el-form-item :label="t('permission.api.form.nameZhCN')" prop="name" for="api-edit-name">
                    <el-input id="api-edit-name" v-model.trim="currentRow.name" :placeholder="t('permission.api.namePlaceholder')"></el-input>
                </el-form-item>
                <el-row :gutter="20">
                    <el-col :span="12">
                        <el-form-item :label="t('permission.api.authMode')" for="api-edit-is-auth">
                            <template #label>
                                <span class="xl-label-with-icon">
                                    {{ t('permission.api.authMode') }}
                                    <el-tooltip effect="dark" :content="t('permission.api.authModeTip')" placement="top">
                                        <el-icon style="font-size: 16px" class="xl-cursor-help">
                                            <i-ant-design-question-circle-outlined />
                                        </el-icon>
                                    </el-tooltip>
                                </span>
                            </template>
                            <el-select id="api-edit-is-auth" v-model="currentRow.is_auth" disabled>
                                <el-option v-for="item in AUTH_MODE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('permission.api.effective')" required for="api-edit-is-effective">
                            <el-select id="api-edit-is-effective" v-model="currentRow.is_effective" disabled>
                                <el-option :label="t('common.yes')" :value="API_PERMISSION_SWITCH_VALUE.YES" />
                                <el-option :label="t('common.no')" :value="API_PERMISSION_SWITCH_VALUE.NO" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="20">
                    <el-col :span="12">
                        <el-form-item prop="sort" for="api-edit-sort">
                            <template #label>
                                <span class="xl-label-with-icon">
                                    {{ t('permission.api.weight') }}
                                    <el-tooltip effect="dark" :content="t('permission.api.weightTip')" placement="top">
                                        <el-icon style="font-size: 16px" class="xl-cursor-help">
                                            <i-ant-design-question-circle-outlined />
                                        </el-icon>
                                    </el-tooltip>
                                </span>
                            </template>
                            <el-input
                                id="api-edit-sort"
                                v-model.number="currentRow.sort"
                                clearable
                                :placeholder="t('permission.api.weightPlaceholder')"
                                @input="handleSortNumberChange"
                                @focus="sortNumericValue = currentRow.sort"
                            ></el-input>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('permission.api.method')" for="api-edit-method">
                            <el-select id="api-edit-method" v-model="currentRow.method" disabled>
                                <el-option v-for="item in METHOD_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-form-item :label="t('permission.api.form.descriptionZhCN')" prop="description" for="api-edit-description">
                    <el-input id="api-edit-description" v-model.trim="currentRow.description" maxlength="255" :placeholder="t('permission.api.descriptionPlaceholder')" show-word-limit type="textarea" />
                </el-form-item>
                <el-form-item :label="t('permission.api.route')" for="api-edit-route">
                    <el-input id="api-edit-route" v-model.trim="currentRow.route" disabled></el-input>
                </el-form-item>
                <el-form-item :label="t('permission.api.funcPath')" for="api-edit-func-path">
                    <el-input id="api-edit-func-path" v-model.trim="currentRow.func_path" disabled></el-input>
                </el-form-item>
            </el-form>
        </xl-drawer>
    </div>
</template>

<style lang="scss" scoped>
:deep(.el-form-item) {
    width: 100%;
}
</style>

<script setup lang="ts">
import PageHeading from '@/components/pageHeading/index.vue'
import { Icon as XlIcon } from '@iconify/vue'
import xlProTable from '@/components/proTable/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import xlActionButtons from '@/components/actionButtons/index.vue'
import { onMounted, computed } from 'vue'
import { usePermission } from '@/composables/usePermission'
import { useClipboard } from '@/composables/useClipboard'
import {
    useApiPermissionList,
    useApiPermissionForm,
    API_PERMISSION_AUTH_MODE,
    API_PERMISSION_AUTH_MODE_OPTIONS,
    API_PERMISSION_METHOD_OPTIONS as METHOD_OPTIONS,
    API_PERMISSION_SWITCH_VALUE,
    type ApiPermission,
} from '@/modules/apiPermission'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'
import { useI18n } from 'vue-i18n'

const { getButtonInfoFull } = usePermission()
const { copyText } = useClipboard()
const buttonInfo = getButtonInfoFull('api:update')
const { t } = useI18n()

const actionButtons = computed(() => {
    return [
        {
            permission: 'api:update',
            buttonInfo: buttonInfo || undefined,
            showIcon: false,
            click: (row: ApiPermission, index: number) => openEditDrawer(2, row, index),
        },
    ]
})

const AUTH_MODE_OPTIONS = computed(() => {
    return API_PERMISSION_AUTH_MODE_OPTIONS.map((item) => {
        if (item.value === API_PERMISSION_AUTH_MODE.NONE) {
            return { ...item, label: t('permission.api.authNone') }
        }
        if (item.value === API_PERMISSION_AUTH_MODE.LOGIN) {
            return { ...item, label: t('permission.api.authLogin') }
        }
        return { ...item, label: t('permission.api.authAuthz') }
    })
})

const onSearch = (model: Record<string, unknown>) => {
    Object.assign(queryWhere, model)
    handleSearch()
}

/* eslint-disable prefer-const */
let { loading, permissionList, pagination, queryWhere, handleSearch, handleSortChange, handleReset, getList } = useApiPermissionList()
/* eslint-enable prefer-const */
const { showDrawer, currentRowRef, currentRow, currentIndex, isSubmitting, sortNumericValue, editFormRules, handleSortNumberChange, openEditDrawer, editConfirmSubmit } = useApiPermissionForm({ refreshList: getList })

onMounted(() => {
    getList()
})

const searchSchema = computed<ProTableSearchSchema>(() => [
    {
        prop: 'keyword',
        label: t('permission.api.keyword'),
        type: 'input',
        placeholder: t('permission.api.keywordPlaceholder'),
        span: 6,
    },
    {
        prop: 'method',
        label: t('permission.api.method'),
        type: 'select',
        placeholder: t('common.placeholders.selectMethod'),
        options: METHOD_OPTIONS,
        span: 4,
    },
    {
        prop: 'is_auth',
        label: t('permission.api.authMode'),
        type: 'select',
        placeholder: t('permission.api.authModePlaceholder'),
        options: AUTH_MODE_OPTIONS.value,
        span: 4,
    },
    {
        prop: 'is_effective',
        label: t('permission.api.effective'),
        type: 'select',
        placeholder: t('permission.api.effectivePlaceholder'),
        options: [
            { label: t('common.yes'), value: API_PERMISSION_SWITCH_VALUE.YES },
            { label: t('common.no'), value: API_PERMISSION_SWITCH_VALUE.NO },
        ],
        span: 4,
    },
])

const columns = computed<ProTableColumns<ApiPermission>>(
    () =>
        [
            {
                prop: 'code',
                sortable: 'custom',
                h_label: 'CODE',
                width: 150,
                overflow: true,
                h_tip: t('permission.api.codeTip'),
                copy: true,
                customRow: true,
            },
            { prop: 'name', h_label: t('permission.api.name'), minWidth: 220, overflow: true },
            { prop: 'route', sortable: 'custom', h_label: t('permission.api.route'), minWidth: 280, overflow: true },
            {
                prop: 'method',
                sortable: 'custom',
                h_label: t('permission.api.method'),
                width: 100,
                type: 'tag',
                tag: {
                    POST: { type: 'primary' },
                    GET: { type: 'success' },
                    PUT: { type: 'warning' },
                    DELETE: { type: 'danger' },
                    other: { type: 'info' },
                },
            },
            {
                prop: 'is_auth',
                h_label: t('permission.api.authMode'),
                align: 'center',
                minWidth: 245,
                type: 'tag',
                tag: {
                    [API_PERMISSION_AUTH_MODE.AUTHZ]: { type: 'success', text: t('permission.api.authAuthz') },
                    [API_PERMISSION_AUTH_MODE.LOGIN]: { type: 'warning', text: t('permission.api.authLogin') },
                    [API_PERMISSION_AUTH_MODE.NONE]: { type: 'info', text: t('permission.api.authNone') },
                },
                h_tip: t('permission.api.authModeTip'),
            },
            {
                prop: 'is_effective',
                h_label: t('permission.api.effective'),
                align: 'center',
                width: 110,
                customRow: true,
                icon: {
                    1: { color: 'var(--el-color-success)', text: 'ant-design:check-outlined' },
                    0: { color: 'var(--el-color-danger)', text: 'ant-design:close-outlined' },
                },
                h_tip: t('permission.api.effectiveTip'),
            },
            {
                prop: 'sort',
                sortable: 'custom',
                h_label: t('permission.api.weight'),
                align: 'center',
                width: 90,
                h_tip: t('permission.api.weightTip'),
            },
            {
                prop: 'func_path',
                h_label: t('permission.api.methodPath'),
                minWidth: 240,
                h_tip: t('permission.api.methodPathTip'),
                overflow: true,
            },
            { prop: 'description', h_label: t('common.labels.description'), minWidth: 260, overflow: true },
        ] as ProTableColumns<ApiPermission>
)
</script>
