<template>
    <xl-drawer v-model="visible" :title="t('permission.position.assign')" :with-reset="false" :loading="!canEdit" :is-submitting="isSubmitting" :on-confirm="save">
        <el-skeleton v-if="!ready" animated />
        <el-form v-else label-position="top">
            <el-form-item :label="t('permission.adminUser.title')">{{ user.nickname || user.username }}</el-form-item>
            <el-empty v-if="!departments.length" :description="t('permission.position.noDepartments')" />
            <el-form-item v-else :label="t('common.labels.department')">
                <el-select :model-value="deptId" :disabled="isSubmitting" @update:model-value="selectDepartment">
                    <el-option v-for="dept in departments" :key="dept.dept_id" :label="dept.dept_name" :value="dept.dept_id" />
                </el-select>
            </el-form-item>
            <el-form-item v-if="activeDepartment" :label="t('permission.position.positions')">
                <el-select v-model="selectedIds" multiple filterable :placeholder="t('permission.position.selectPositions')" :disabled="isSubmitting || !canEdit">
                    <el-option v-for="option in choices" :key="option.id" :value="option.id" :label="option.name" :disabled="cannotAdd(option)">
                        <span>{{ option.name }} · {{ option.code }}</span>
                        <span v-if="option.status === 0"> · {{ t('common.status.disabled') }}</span>
                        <span v-else-if="option.has_roles"> · {{ t('permission.position.withRoles') }}</span>
                    </el-option>
                </el-select>
            </el-form-item>
            <h3 class="sources-title">{{ t('permission.position.roleSources') }}</h3>
            <dl class="role-preview">
                <dt>{{ t('permission.position.directRoles') }}</dt>
                <dd>{{ summarizeRoles(directRoles) }}</dd>
                <template v-if="activeDepartment">
                    <dt>{{ t('permission.position.departmentRoles') }}</dt>
                    <dd>{{ summarizeRoles(activeDepartment.department_roles) }}</dd>
                </template>
                <template v-for="position in selectedPositions" :key="position.id">
                    <dt>
                        {{ t('permission.position.fromPosition', { name: position.name }) }} <span v-if="position.status === 0">({{ t('common.status.disabled') }})</span>
                    </dt>
                    <dd>{{ summarizeRoles(position.roles) }}</dd>
                </template>
            </dl>
            <el-alert v-if="activeDepartment && !activeDepartment.can_assign_positions" :title="t('permission.position.readonlyDepartment')" type="info" :closable="false" />
            <el-alert v-else-if="optionsFailed" :title="t('permission.position.optionsFailed')" type="error" :closable="false" />
            <el-alert v-else-if="activeDepartment" :title="t('permission.position.departmentScope')" type="info" :closable="false" />
            <p v-if="canEdit && !canAssignRoles" class="field-help">{{ t('permission.position.assignRestriction') }}</p>
        </el-form>
    </xl-drawer>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import xlDrawer from '@/components/drawer/index.vue'
import { bindAdminUserPositions, getAdminUserPositions, getPositionOptions, type DepartmentPositions, type PositionRole, type PositionOption } from '@/api/position'
import { useSubmitLock } from '@/composables/useSubmitLock'
import type { AdminUser } from '@/types/adminUser'
import { Logger } from '@/utils/logger'

const props = defineProps<{ user: AdminUser }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n()
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const visible = computed({ get: () => true, set: () => emit('close') })
const ready = ref(false)
const optionsFailed = ref(false)
const directRoles = ref<PositionRole[]>([])
const departments = ref<DepartmentPositions[]>([])
const options = ref<PositionOption[]>([])
const deptId = ref<number>()
const selectedIds = ref<number[]>([])
const activeDepartment = computed(() => departments.value.find((dept) => dept.dept_id === deptId.value))
const canEdit = computed(() => Boolean(ready.value && !optionsFailed.value && activeDepartment.value?.can_assign_positions))
const canAssignRoles = computed(() => activeDepartment.value?.can_assign_role_positions === true)
const choices = computed(() => [...new Map([...options.value, ...(activeDepartment.value?.positions || [])].map((option) => [option.id, option])).values()])

const selectedPositions = computed(() => choices.value.filter((position) => selectedIds.value.includes(position.id)))

function summarizeRoles(roles: PositionRole[]) {
    return roles.map((role) => (role.status === 0 ? t('permission.position.disabledName', { name: role.name }) : role.name)).join(', ') || t('permission.position.noRoles')
}

function cannotAdd(option: PositionOption) {
    const assigned = activeDepartment.value?.positions.some((item) => item.id === option.id)
    return !assigned && (option.status !== 1 || (option.has_roles && !canAssignRoles.value))
}

function selectDepartment(id: number) {
    deptId.value = id
    selectedIds.value = activeDepartment.value?.positions.map((option) => option.id) || []
}

onMounted(async () => {
    try {
        const assignments = await getAdminUserPositions(props.user.id)
        directRoles.value = assignments.direct_roles
        departments.value = assignments.departments
        if (departments.value.length) selectDepartment(departments.value[0].dept_id)
        if (departments.value.some((dept) => dept.can_assign_positions)) {
            try {
                options.value = await getPositionOptions()
            } catch (error) {
                optionsFailed.value = true
                Logger.error('加载可选岗位失败', error)
            }
        }
        ready.value = true
    } catch (error) {
        Logger.error('加载管理员岗位失败', error)
        emit('close')
    }
})

async function save() {
    const department = activeDepartment.value
    if (!canEdit.value || !department) return
    await runWithSubmitLock(async () => {
        await bindAdminUserPositions(props.user.id, department.dept_id, [...selectedIds.value])
        ElMessage.success(t('common.result.operationSuccess'))
        emit('saved')
        emit('close')
    })
}
</script>

<style scoped>
.field-help {
    color: var(--el-text-color-secondary);
}
.sources-title,
.role-preview {
    color: var(--el-text-color-primary);
}
.sources-title {
    margin: var(--xl-space-4) 0 var(--xl-space-2);
}
.role-preview {
    margin: 0 0 var(--xl-space-4);
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 16px;
}
.role-preview dt {
    font-weight: 600;
}
.role-preview dd {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>
