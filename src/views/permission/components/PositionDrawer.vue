<template>
    <xl-drawer v-model="visible" :title="title" :with-reset="false" :loading="!ready || previewLoading || previewError" :is-submitting="isSubmitting" :on-confirm="submit" size="md">
        <el-skeleton v-if="!ready" animated />
        <el-descriptions v-else-if="mode === 'detail'" :column="1" border>
            <el-descriptions-item :label="t('permission.position.name')">{{ form.name }}</el-descriptions-item>
            <el-descriptions-item :label="t('permission.position.code')">{{ form.code }}</el-descriptions-item>
            <el-descriptions-item :label="t('common.labels.status')">{{ t(form.status === 1 ? 'common.status.enabled' : 'common.status.disabled') }}</el-descriptions-item>
            <el-descriptions-item :label="t('common.labels.sort')">{{ form.sort }}</el-descriptions-item>
            <el-descriptions-item :label="t('permission.position.remark')">{{ form.remark || '—' }}</el-descriptions-item>
            <el-descriptions-item :label="t('permission.position.users')">{{ detail?.assigned_user_count }}</el-descriptions-item>
        </el-descriptions>
        <el-form v-else-if="mode === 'roles'" label-position="top">
            <el-form-item :label="t('permission.position.name')">{{ form.name }} · {{ form.code }}</el-form-item>
            <el-form-item :label="t('permission.position.grantedRoles')">
                <el-select :model-value="roleIds" multiple filterable remote :remote-method="searchRoleOptions" :loading="searchingRoleOptions" @update:model-value="updatePreview" :placeholder="t('common.placeholders.selectRole')">
                    <el-option v-for="role in roleOptions" :key="role.id" :label="role.name" :value="role.id" />
                </el-select>
            </el-form-item>
            <p>{{ t('permission.position.affectsUsers', { count: detail?.assigned_user_count }) }}</p>
        </el-form>
        <el-form v-else ref="formRef" :model="form" :rules="rules" label-position="top">
            <el-form-item :label="t('permission.position.name')" prop="name"><el-input v-model.trim="form.name" maxlength="60" /></el-form-item>
            <el-form-item :label="t('permission.position.code')" prop="code"><el-input v-model.trim="form.code" maxlength="60" /></el-form-item>
            <el-form-item :label="t('common.labels.status')" prop="status">
                <el-select v-model="form.status">
                    <el-option :value="1" :label="t('common.status.enabled')" :disabled="enableRestricted" />
                    <el-option :value="0" :label="t('common.status.disabled')" />
                </el-select>
                <span v-if="enableRestricted" class="field-help">{{ t('permission.position.superEnable') }}</span>
            </el-form-item>
            <el-form-item :label="t('common.labels.sort')" prop="sort"><el-input-number v-model="form.sort" :min="0" :max="16777215" :precision="0" /></el-form-item>
            <el-form-item :label="t('permission.position.remark')" prop="remark"><el-input v-model.trim="form.remark" type="textarea" maxlength="255" :rows="3" show-word-limit /></el-form-item>
        </el-form>
        <RolePreviewPanel v-if="ready && (mode === 'detail' || mode === 'roles')" :roles="preview" :loading="previewLoading" :failed="previewError" @retry="updatePreview(roleIds)" />
        <template v-if="mode === 'detail'" #footer
            ><el-button @click="visible = false">{{ t('common.actions.close') }}</el-button></template
        >
    </xl-drawer>
</template>

<script lang="ts">
export type PositionMode = 'create' | 'edit' | 'detail' | 'roles'
</script>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import xlDrawer from '@/components/drawer/index.vue'
import { bindPositionRoles, createPosition, getPositionDetail, previewPositionRoles, updatePosition, type PositionDetail, type PositionRolePreview, type PositionFields } from '@/api/position'
import RolePreviewPanel from './PositionRolePreview.vue'
import { useRoleBindingOptions } from '@/modules/permission/useRoleBindingOptions'
import { parseRoleIds } from '@/modules/permission/roleBinding'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { validateFormSafely } from '@/modules/shared/form'
import { useAuthStore } from '@/stores/auth'
import { Logger } from '@/utils/logger'

const props = defineProps<{ mode: PositionMode; id?: number }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const visible = computed({ get: () => true, set: () => emit('close') })
const ready = ref(props.mode === 'create')
const formRef = ref<FormInstance>()
const form = reactive<Omit<PositionFields, 'sort'> & { sort: number | null | undefined }>({ name: '', code: '', sort: 0, status: 1, remark: '' })
const detail = ref<PositionDetail>()
const roleIds = ref<number[]>([])
const { roleOptions, searchingRoleOptions, rememberRoleOptions, searchRoleOptions } = useRoleBindingOptions(() => roleIds.value)
const preview = ref<PositionRolePreview[]>([])
const previewLoading = ref(false)
const previewError = ref(false)
let previewVersion = 0
async function updatePreview(selection: number[]) {
    if (!props.id) return
    const version = ++previewVersion
    const ids = parseRoleIds(selection)
    preview.value = []
    if (!ids) {
        previewLoading.value = false
        previewError.value = true
        return
    }
    roleIds.value = ids
    previewError.value = false
    previewLoading.value = true
    try {
        const response = await previewPositionRoles(props.id, ids)
        if (version !== previewVersion) return
        const selected = new Set(ids)
        if (response.id !== props.id || !Array.isArray(response.preview_roles) || response.preview_roles.some((role) => !selected.delete(role.id)) || selected.size) {
            previewError.value = true
            return
        }
        preview.value = response.preview_roles
    } catch (error) {
        if (version === previewVersion) previewError.value = true
        Logger.error('加载岗位权限预览失败', error)
    } finally {
        if (version === previewVersion) previewLoading.value = false
    }
}
const title = computed(() => t({ create: 'permission.position.add', edit: 'permission.position.edit', detail: 'permission.position.detail', roles: 'permission.position.bindRoles' }[props.mode]))
const enableRestricted = computed(() => Boolean(detail.value?.status === 0 && detail.value.role_ids.length && Number(auth.userInfo.is_super_admin) !== 1))
const rules = computed<FormRules>(() => ({
    name: [{ required: true, message: t('permission.position.nameRequired'), trigger: 'blur' }],
    code: [{ required: true, message: t('permission.position.codeRequired'), trigger: 'blur' }],
    sort: [{ type: 'integer', required: true, min: 0, max: 16777215, message: t('permission.position.sortRange'), trigger: 'blur' }],
}))

onMounted(async () => {
    if (!props.id) return
    try {
        const [position] = await Promise.all([getPositionDetail(props.id), props.mode === 'roles' ? searchRoleOptions() : undefined])
        const ids = parseRoleIds(position.role_ids)
        if (position.id !== props.id || !ids) {
            ElMessage.error(t('permission.common.invalidRoleBinding'))
            emit('close')
            return
        }
        detail.value = position
        const { name, code, sort, status, remark } = position
        Object.assign(form, { name, code, sort, status, remark })
        roleIds.value = ids
        rememberRoleOptions(position.roles)
        preview.value = position.roles
        ready.value = true
    } catch (error) {
        Logger.error('加载岗位详情失败', error)
        emit('close')
    }
})

async function submit() {
    if (!ready.value || previewLoading.value || previewError.value || props.mode === 'detail') return
    await runWithSubmitLock(async () => {
        if (props.mode === 'roles' && props.id) {
            await bindPositionRoles(props.id, [...roleIds.value])
        } else {
            if (!(await validateFormSafely(formRef.value, title.value)) || form.sort == null) return
            const payload = { ...form, sort: form.sort }
            if (props.id) await updatePosition({ id: props.id, ...payload })
            else await createPosition(payload)
        }
        ElMessage.success(t('common.result.operationSuccess'))
        emit('saved')
        emit('close')
    })
}
</script>

<style scoped>
.field-help {
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
}
</style>
