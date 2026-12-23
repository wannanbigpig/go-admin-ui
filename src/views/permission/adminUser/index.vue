<template>
    <div>
        <PageHeading :title="t('permission.adminUser.title')" :description="t('permission.adminUser.pageDescription')" />
        <xl-pro-table :search-model="queryWhere" :columns="columns" :search-schema="searchSchema" :loading="loading" :data="adminUserList" :pagination="pagination" @search="onSearch" @reset="handleReset" @sort-change="handleSortChange">
            <template #actions>
                <xl-action-button v-permission="'adminUser:add'" :show-icon="false" type="primary" code="adminUser:add" @click="openEditDrawer(1)" />
            </template>
            <template #td="{ item, val, row }">
                <el-avatar v-if="item.avatar" :size="50" :src="getImageUrl(String(val))" :alt="row.nickname || row.username || ''">
                    <el-icon size="32">
                        <i-ep-avatar />
                    </el-icon>
                </el-avatar>
                <div v-else-if="item.eye" style="display: flex; align-items: center; gap: 3px">
                    <span>{{ val || '-' }}</span>
                    <el-button
                        v-if="hasSensitiveValue(row, String(item.prop))"
                        link
                        :aria-label="t('common.actions.toggleField', { field: item.h_label })"
                        :aria-pressed="isFieldRevealed(row, String(item.prop))"
                        :disabled="isFullInfoLoading(row, String(item.prop))"
                        @click="item.getFullInfo?.(row, item)"
                    >
                        <el-icon>
                            <i-ep-loading v-if="isFullInfoLoading(row, String(item.prop))" />
                            <i-ant-design-eye-invisible-outlined v-else-if="isFieldRevealed(row, String(item.prop))" />
                            <i-ant-design-eye-outlined v-else />
                        </el-icon>
                    </el-button>
                </div>
                <span v-else-if="item.copy" class="xl-label-with-icon">
                    <span>{{ val }}</span>
                    <el-button link :aria-label="t('common.detail.copyValue', { label: t('common.labels.username') })" @click.stop="copyUsername(String(val))">
                        <el-icon><i-ep-copy-document /></el-icon>
                    </el-button>
                </span>
                <span v-else>{{ val }}</span>
            </template>
            <template #operation>
                <!-- @vue-generic {AdminUser} -->
                <xl-action-column :width="200" :buttons="actionButtons" />
            </template>
        </xl-pro-table>
        <!-- 编辑抽屉 -->
        <xl-drawer v-model="showDrawer" :title="formTitle" :formRef="formDataRef" :onConfirm="editConfirmSubmit" :isSubmitting="isSubmitting" :loading="detailLoading || avatarUploadRef?.loading" size="md">
            <el-form v-loading="detailLoading" ref="formDataRef" size="default" :model="formData" label-position="top" :rules="getDynamicRules(formData.id)" :key="currentIndex ?? 0">
                <el-row>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.avatar')" prop="avatar">
                            <AvatarUpload v-if="showDrawer && !detailLoading" ref="avatarUploadRef" v-model="formData.avatar" :disabled="isSubmitting" :max-size="ADMIN_USER_AVATAR_CONFIG.MAX_SIZE" />
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="20">
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.nickname')" prop="nickname">
                            <el-input v-model.trim="formData.nickname" :placeholder="t('common.placeholders.inputNickname')"></el-input>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.username')" prop="username">
                            <el-input v-model.trim="formData.username" :placeholder="t('common.placeholders.inputUsername')" :disabled="isEditMode"></el-input>
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="20">
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.phone')" prop="phone_number">
                            <el-input v-model.trim="formData.phone_number" :disabled="editingSelf" :placeholder="t('common.placeholders.inputPhone')" />
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.email')" prop="email">
                            <el-input v-model.trim="formData.email" :placeholder="t('common.placeholders.inputEmail')"></el-input>
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="20">
                    <el-col :span="12">
                        <el-form-item prop="dept_ids" :label="t('common.labels.department')">
                            <el-select v-model="formData.dept_ids" :placeholder="t('common.placeholders.selectDepartment')" clearable filterable multiple>
                                <el-option v-for="dept in departmentFormOptions" :key="dept.value" :label="dept.label" :value="dept.value" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item prop="status" :label="t('common.labels.status')">
                            <el-select v-model="formData.status" :placeholder="t('common.placeholders.selectStatus')" :disabled="isRootAdminEditing">
                                <el-option :label="t('common.status.enabled')" :value="ADMIN_USER_STATUS.NORMAL" />
                                <el-option :label="t('common.status.disabled')" :value="ADMIN_USER_STATUS.DISABLED" />
                            </el-select>
                        </el-form-item>
                    </el-col>
                </el-row>

                <el-alert v-if="editingSelf" type="info" :closable="false" :title="t('permission.adminUser.selfCredentials')" class="xl-m-bottom-16" />
                <el-row v-if="canSetPassword" :gutter="20">
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.password')" prop="password">
                            <el-input v-model="formData.password" :placeholder="t('common.placeholders.inputPassword')" type="password" show-password></el-input>
                        </el-form-item>
                    </el-col>
                    <el-col :span="12">
                        <el-form-item :label="t('common.labels.confirmPassword')" prop="confirm_password">
                            <el-input v-model="formData.confirm_password" :placeholder="t('common.placeholders.inputConfirmPassword')" type="password" show-password></el-input>
                        </el-form-item>
                    </el-col>
                </el-row>
                <el-row :gutter="20">
                    <el-col :span="24">
                        <el-form-item prop="is_super_admin" :label="t('permission.adminUser.isSuperAdmin')">
                            <div style="width: 100%">
                                <el-switch
                                    :model-value="formData.is_super_admin"
                                    @update:model-value="updateSuperAdmin"
                                    :active-value="1"
                                    :inactive-value="0"
                                    :disabled="isRootAdminEditing"
                                    inline-prompt
                                    :active-text="t('common.yes')"
                                    :inactive-text="t('common.no')"
                                />
                                <el-collapse-transition>
                                    <div v-if="formData.is_super_admin === 1" style="margin-top: 8px">
                                        <el-alert :title="t('permission.adminUser.superAdminWarning')" type="error" :closable="false" show-icon style="padding: 8px 12px; line-height: 1.4" />
                                    </div>
                                </el-collapse-transition>
                            </div>
                        </el-form-item>
                    </el-col>
                </el-row>
            </el-form>
        </xl-drawer>

        <AdminUserPositionDrawer v-if="positionUser" :key="positionUser.id" :user="positionUser" @close="positionUser = null" @saved="getList()" />

        <!-- 绑定角色抽屉 -->
        <xl-drawer v-model="showBindRoleDrawer" :title="t('permission.adminUser.bindRoleTitle')" :on-reset="resetRoleBinding" :loading="roleOptionsLoading" :onConfirm="bindRoleConfirmSubmit" :isSubmitting="isBindingRole" size="lg">
            <el-skeleton v-if="roleOptionsLoading" animated />
            <el-form v-else ref="bindRoleFormRef" size="default" :model="bindRoleData" label-position="top" :rules="bindRoleRules">
                <el-form-item :label="t('permission.adminUser.title')">
                    <el-input :model-value="currentAdminUserName" disabled></el-input>
                </el-form-item>
                <RoleBindingTransfer
                    :key="roleTransferKey"
                    :model-value="bindRoleData.role_ids"
                    :options="roleOptions"
                    :searching="searchingRoleOptions"
                    @search="searchRoleOptions"
                    @update:model-value="updateRoleSelection"
                />
            </el-form>
        </xl-drawer>
    </div>
</template>

<script setup lang="ts">
import PageHeading from '@/components/pageHeading/index.vue'
import { useClipboard } from '@/composables/useClipboard'
import xlProTable from '@/components/proTable/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import RoleBindingTransfer from '../components/RoleBindingTransfer.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlActionColumn from '@/components/tableList/ActionColumn.vue'
import AvatarUpload from '@/components/avatarUpload/index.vue'
import { getImageUrl } from '@/utils/helper'
import { onMounted, computed, ref } from 'vue'
import AdminUserPositionDrawer from '../components/AdminUserPositionDrawer.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePermission } from '@/composables/usePermission'
import { useAuthStore } from '@/stores/auth'
import { CONFIRM_DIALOG_TITLE, CONFIRM_MESSAGES, RESULT_MESSAGES } from '@/constants/messages'
import { ErrorCode } from '@/constants/errorCodes'
import { isApiPayload } from '@/utils/request'
import { ADMIN_USER_AVATAR_CONFIG, ADMIN_USER_STATUS, isRootAdminUser } from '@/modules/adminUser/model'
import { removeAdminUser } from '@/modules/adminUser/service'
import { useAdminUserList } from '@/modules/adminUser/useAdminUserList'
import { useAdminUserForm } from '@/modules/adminUser/useAdminUserForm'
import { useAdminUserRoleBinding } from '@/modules/adminUser/useAdminUserRoleBinding'
import type { AdminUser } from '@/types/adminUser'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'
import { useI18n } from 'vue-i18n'

const { getButtonInfoFull } = usePermission()
const updateButtonInfo = getButtonInfoFull('adminUser:update')
const bindRoleButtonInfo = getButtonInfoFull('adminUser:bindRole')
const deleteButtonInfo = getButtonInfoFull('adminUser:delete')
const { t } = useI18n()
const { copyText } = useClipboard()
const copyUsername = async (username: string) => {
    if (await copyText(username)) {
        ElMessage.success(t('common.actions.copySuccess'))
    } else {
        ElMessage.error(t('common.detail.copyFailed'))
    }
}

const onSearch = (model: Partial<typeof queryWhere>) => {
    Object.assign(queryWhere, model)
    handleSearch()
}

/* eslint-disable prefer-const */
let {
    loading,
    adminUserList,
    departmentOptions,
    departmentFormOptions,
    queryWhere,
    pagination,
    getList,
    getDepartmentOptions,
    handleSearch,
    handleSortChange,
    handleReset,
    toggleFullInfo,
    isFullInfoLoading,
    isFieldRevealed,
} = useAdminUserList()
/* eslint-enable prefer-const */

const auth = useAuthStore()
const { showDrawer, formDataRef, avatarUploadRef, formTitle, currentIndex, isSubmitting, detailLoading, formData, isEditMode, isRootAdminEditing, editingSelf, canSetPassword, getDynamicRules, openEditDrawer, editConfirmSubmit } = useAdminUserForm({ currentUserId: () => auth.userInfo.id, refreshList: getList })

const updateSuperAdmin = (value: unknown) => {
    if (value === 0 || value === 1) formData.is_super_admin = value
}

const {
    showBindRoleDrawer,
    bindRoleFormRef,
    isBindingRole,
    currentAdminUserName,
    roleOptions,
    roleOptionsLoading,
    roleTransferKey,
    resetRoleBinding,
    searchingRoleOptions,
    searchRoleOptions,
    bindRoleData,
    bindRoleRules,
    updateRoleSelection,
    handleBindRole,
    bindRoleConfirmSubmit,
} = useAdminUserRoleBinding({ refreshList: getList })

const positionUser = ref<AdminUser | null>(null)

const actionButtons = computed(() => {
    return [
        {
            permission: 'adminUser:update',
            buttonInfo: updateButtonInfo || undefined,
            showIcon: false,
            showText: true,
            click: (row: AdminUser, index: number) => openEditDrawer(2, row, index),
        },
        {
            permission: 'adminUser:bindRole',
            buttonInfo: bindRoleButtonInfo || undefined,
            showIcon: false,
            showText: true,
            click: (row: AdminUser) => handleBindRole(row),
            visible: () => auth.userInfo.can_bind_direct_roles !== false,
            disabled: isRootAdminUser,
            tooltip: (row: AdminUser) => (isRootAdminUser(row) ? t('permission.adminUser.rootRoleBindingForbidden') : ''),
        },
        {
            permission: 'adminUser:bindPosition',
            buttonInfo: getButtonInfoFull('adminUser:bindPosition') || undefined,
            text: t('permission.position.assign'),
            showIcon: false,
            showText: true,
            click: (row: AdminUser) => {
                positionUser.value = row
            },
        },
        {
            permission: 'adminUser:delete',
            buttonInfo: deleteButtonInfo || undefined,
            showIcon: false,
            showText: true,
            click: (row: AdminUser) => handleDelete(row),
            disabled: (row: AdminUser) => isRootAdminUser(row),
            tooltip: (row: AdminUser) => (isRootAdminUser(row) ? t('permission.adminUser.superAdminDeleteForbidden') : ''),
            divided: true,
        },
    ]
})

const handleDelete = async (row: AdminUser) => {
    if (row.id === 1) {
        ElMessage.warning(t('permission.adminUser.rootDeleteForbidden'))
        return
    }

    try {
        await ElMessageBox.confirm(t(CONFIRM_MESSAGES.DELETE_ADMIN_USER), t(CONFIRM_DIALOG_TITLE), {
            type: 'warning',
        })
        await removeAdminUser(row.id)
        ElMessage.success(t(RESULT_MESSAGES.DELETE_SUCCESS))
        getList()
    } catch (error) {
        if (isApiPayload(error) && error.code === ErrorCode.UserHasOpenWorkOrders) {
            ElMessage.warning(t('permission.adminUser.deleteOpenWorkOrders'))
        } else if (error !== 'cancel' && error !== 'close') {
            ElMessage.error(t(RESULT_MESSAGES.DELETE_FAILED))
        }
    }
}

const hasSensitiveValue = (row: AdminUser, field: string) => {
    if (field !== 'phone_number' && field !== 'email') return false
    const value = row[field]
    return value !== null && value !== undefined && String(value).trim() !== ''
}

onMounted(() => {
    getList()
    getDepartmentOptions()
})

const statusOptions = computed(() => [
    { label: t('common.status.enabled'), value: ADMIN_USER_STATUS.NORMAL },
    { label: t('common.status.disabled'), value: ADMIN_USER_STATUS.DISABLED },
])

const searchSchema = computed<ProTableSearchSchema<typeof queryWhere>>(() => [
    {
        prop: 'username',
        label: t('common.labels.username'),
        type: 'input',
        placeholder: t('common.placeholders.inputUsername'),
        span: 4,
    },
    {
        prop: 'status',
        label: t('common.labels.status'),
        type: 'select',
        placeholder: t('common.placeholders.selectStatus'),
        options: statusOptions.value,
        span: 3,
    },
    {
        prop: 'dept_id',
        label: t('common.labels.department'),
        type: 'select',
        placeholder: t('common.placeholders.selectDepartment'),
        options: departmentOptions.value,
        span: 4,
    },
])

const columns = computed<ProTableColumns<AdminUser, typeof queryWhere>>(() => [
    { prop: 'id', sortable: 'custom', align: 'center', h_label: t('common.labels.id') },
    { prop: 'avatar', align: 'center', h_label: t('common.labels.avatar'), width: 100, customRow: true, avatar: true },
    { prop: 'nickname', compactFirst: true, sortable: 'custom', h_label: t('common.labels.nickname'), width: 160, overflow: true },
    {
        prop: 'username',
        sortable: 'custom',
        h_label: t('common.labels.username'),
        width: 120,
        overflow: true,
        h_tip: t('permission.adminUser.usernameTip'),
        copy: true,
        customRow: true,
    },
    {
        prop: 'phone_number',
        h_label: t('common.labels.phone'),
        minWidth: 160,
        customRow: true,
        eye: true,
        getFullInfo: (row) => toggleFullInfo(row, 'phone_number'),
        formatter: (row: AdminUser) => {
            if (!row.phone_number) return ''
            return row.country_code ? `+${row.country_code} ${row.phone_number}` : row.phone_number
        },
    },
    {
        prop: 'email',
        h_label: t('common.labels.email'),
        minWidth: 180,
        customRow: true,
        eye: true,
        getFullInfo: (row) => toggleFullInfo(row, 'email'),
    },
    {
        prop: 'departments',
        h_label: t('common.labels.department'),
        minWidth: 200,
        customRow: true,
        formatter: (row: AdminUser) => {
            if (!Array.isArray(row.departments) || row.departments.length === 0) {
                return '-'
            }
            return row.departments.map((dept) => dept.name).join(', ')
        },
    },
    {
        prop: 'positions',
        h_label: t('permission.position.positions'),
        minWidth: 180,
        overflow: true,
        formatter: (row: AdminUser) =>
            row.positions?.map((item) => {
                const name = item.status === 0 ? t('permission.position.disabledName', { name: item.position_name }) : item.position_name
                return [item.dept_name, name].join(' / ')
            }).join(', ') || '—',
    },
    {
        prop: 'is_super_admin',
        h_label: t('permission.adminUser.isSuperAdmin'),
        align: 'center',
        width: 120,
        type: 'tag',
        tag: {
            1: { type: 'success', text: t('common.yes') },
            0: { type: 'info', text: t('common.no') },
        },
    },
    {
        prop: 'status',
        h_label: t('common.labels.status'),
        align: 'center',
        width: 120,
        type: 'tag',
        tag: {
            [ADMIN_USER_STATUS.NORMAL]: { type: 'success', text: t('common.status.enabled') },
            [ADMIN_USER_STATUS.DISABLED]: { type: 'danger', text: t('common.status.disabled') },
        },
        h_tip: t('permission.adminUser.statusTip'),
    },
    { prop: 'created_at', sortable: 'custom', align: 'center', h_label: t('common.labels.createdAt'), width: 160 },
    { prop: 'updated_at', sortable: 'custom', align: 'center', h_label: t('common.labels.updatedAt'), width: 160 },
    { prop: 'last_login', align: 'center', h_label: t('permission.adminUser.lastLoginAt'), width: 160 },
    { prop: 'last_ip', align: 'center', h_label: t('permission.adminUser.lastLoginIp'), width: 150 },
])
</script>

<style lang="scss" scoped>
.avatar-uploader .avatar {
    width: 98px;
    height: 98px;
    display: block;
}
.avatar-uploader :deep(.el-upload) {
    border: 1px dashed var(--el-border-color);
    border-radius: var(--xl-radius-md);
    cursor: pointer;
    position: relative;
    overflow: hidden;
    &:hover {
        border-color: var(--el-color-primary);
    }
}
.avatar-uploader-icon {
    font-size: 28px;
    color: var(--el-text-color-secondary);
    width: 98px;
    height: 98px;
    text-align: center;
    line-height: 98px;
}
</style>
