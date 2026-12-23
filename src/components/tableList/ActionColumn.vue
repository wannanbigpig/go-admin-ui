<template>
    <!-- @vue-generic {T} -->
    <el-table-column :width="compact ? 112 : width" :label="t('common.labels.operation')" align="center" fixed="right">
        <template #default="scope">
            <xl-action-buttons class="column-actions" :buttons="typeof buttons === 'function' ? buttons(scope) : buttons" :scope="scope" :max-visible-buttons="compact ? 1 : maxVisibleButtons" />
        </template>
    </el-table-column>
</template>

<script setup lang="ts" generic="T extends object">
import { inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import xlActionButtons, { type ActionButtonConfig, type TableScope } from '@/components/actionButtons/index.vue'
import { compactTableKey } from './layout'

defineProps<{
    width: number
    buttons: ActionButtonConfig<T>[] | ((scope: TableScope<T>) => ActionButtonConfig<T>[])
    maxVisibleButtons?: number
}>()

const { t } = useI18n()
const compact = inject(compactTableKey, ref(false))
</script>

<style scoped lang="scss">
.column-actions {
    flex-wrap: wrap;

    // 权限过滤后只剩一个操作时，长文案也要完整可见。
    :deep(.xl-action-button-wrapper),
    :deep(.xl-action-button-tooltip-trigger),
    :deep(.xl-action-button-wrapper .el-button) {
        min-width: 0;
        max-width: 100%;
    }

    :deep(.xl-action-button-wrapper .el-button) {
        height: auto;
        white-space: normal;
        overflow-wrap: anywhere;
        line-height: 1.4;
    }
}
</style>
