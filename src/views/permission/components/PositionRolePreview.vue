<template>
    <section class="role-preview" :aria-label="t('permission.position.grantedRoles')">
        <h3>{{ t('permission.position.grantedRoles') }}</h3>
        <el-alert :title="t('permission.position.scopeHint')" type="info" :closable="false" />
        <el-skeleton v-if="loading" animated />
        <p v-else-if="failed">
            {{ t('permission.position.previewFailed') }} <el-button link type="primary" @click="$emit('retry')">{{ t('common.actions.retry') }}</el-button>
        </p>
        <p v-else-if="!roles.length">{{ t('permission.position.noRoles') }}</p>
        <article v-for="role in rolePreviews" :key="role.id">
            <h4>
                {{ role.name }} <el-tag v-if="role.disabled" type="info">{{ t('common.status.disabled') }}</el-tag>
            </h4>
            <dl>
                <dt>{{ t('permission.role.dataScope') }}</dt>
                <dd>
                    {{ role.scopeLabel }}
                    <span v-if="role.departmentNames !== undefined">({{ role.departmentNames }})</span>
                </dd>
                <template v-for="group in role.groups" :key="group.label">
                    <dt>{{ t(group.label) }}</dt>
                    <dd>{{ group.names }}</dd>
                </template>
            </dl>
        </article>
    </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { MENU_STATUS, MENU_TYPE } from '@/modules/menu/model'
import { DATA_SCOPE_OPTIONS, ROLE_STATUS } from '@/modules/role/model'
import type { PositionRolePreview } from '@/api/position'

const props = defineProps<{ roles: PositionRolePreview[]; loading: boolean; failed: boolean }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()

const rolePreviews = computed(() =>
    props.roles.map((role) => {
        const menus: string[] = []
        const buttons: string[] = []
        for (const node of role.menus) {
            const group = node.type === MENU_TYPE.BUTTON ? buttons : menus
            const name = node.title || node.code
            group.push(node.status === MENU_STATUS.DISABLED ? t('permission.position.disabledName', { name }) : name)
        }
        const scope = DATA_SCOPE_OPTIONS.find((option) => option.value === role.data_scope)
        return {
            id: role.id,
            name: role.name,
            disabled: role.status === ROLE_STATUS.DISABLED,
            scopeLabel: t(scope?.label || 'common.unknown'),
            departmentNames: role.departments.length ? role.departments.map((dept) => dept.name).join(', ') : undefined,
            groups: [
                { label: 'permission.position.menus', names: menus.join(', ') || '—' },
                { label: 'permission.position.buttons', names: buttons.join(', ') || '—' },
            ],
        }
    })
)
</script>
<style scoped>
.role-preview {
    color: var(--el-text-color-primary);
    margin-top: var(--xl-space-4);
}
.role-preview h3,
.role-preview h4 {
    margin: var(--xl-space-3) 0;
}
.role-preview article {
    padding: var(--xl-space-2) 0;
    border-bottom: 1px solid var(--el-border-color-light);
}
.role-preview dl {
    margin: var(--xl-space-2) 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 16px;
}
.role-preview dt,
.role-preview p {
    color: var(--el-text-color-secondary);
}
.role-preview dd {
    margin: 0;
    overflow-wrap: anywhere;
}
</style>
