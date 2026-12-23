<template>
    <el-form-item :label="t('common.actions.search')">
        <el-input v-model="keyword" :placeholder="t('permission.common.searchRoles')" clearable @keydown.enter.prevent="emit('search', keyword)" @clear="emit('search', '')" />
    </el-form-item>
    <el-form-item :label="t('common.labels.role')" prop="role_ids">
        <el-transfer
            v-loading="searching"
            class="role-transfer"
            :model-value="modelValue"
            :props="{ key: 'id', label: 'name' }"
            :data="options"
            :titles="[t('permission.common.allRoles'), t('permission.common.boundRoles')]"
            :target-order="targetOrder"
            @update:model-value="emit('update:modelValue', $event)"
        />
    </el-form-item>
</template>

<script setup lang="ts">
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RoleOption } from '@/api/permission'

defineProps<{
    modelValue: number[]
    options: RoleOption[]
    searching: boolean
    targetOrder?: 'original' | 'push'
}>()
const emit = defineEmits<{ 'update:modelValue': [ids: (string | number)[]]; search: [keyword: string] }>()
const { t } = useI18n()
const keyword = shallowRef('')
</script>

<style scoped>
.role-transfer {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    width: 100%;
}

.role-transfer :deep(.el-transfer-panel) {
    width: 100%;
}

.role-transfer :deep(.el-transfer__buttons) {
    display: flex;
    padding: 0 16px;
}
</style>
