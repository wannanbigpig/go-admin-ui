<template>
    <div ref="container" class="xl-pagination-container">
        <el-pagination
            :page-sizes="[10, 15, 20, 50, 100]"
            :layout="compact ? 'total, sizes, jumper, ->, prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
            :pager-count="compact ? 5 : 7"
            :size="compact ? 'small' : undefined"
            v-model:current-page="currentPageValue"
            v-model:page-size="pageSizeValue"
            :total="total"
            class="xl-pagination"
            :class="{ 'xl-pagination--compact': compact }"
        />
    </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useCompactWidth } from '@/composables/useCompactWidth'
import { usePaginationEvents, type PaginationOptions } from './usePaginationEvents'

// ==================== Props 定义 ====================
interface Props extends Partial<PaginationOptions> {
    /** 兼容旧的每页条数属性 */
    page_size?: number
}

const props = withDefaults(defineProps<Props>(), {
    currentPage: undefined,
    pageSize: undefined,
    total: 0,
    page: undefined,
    page_size: undefined,
    pageSizeChange: undefined,
    pageChange: undefined,
})

// ==================== Emits 定义 ====================
const emit = defineEmits<{
    (e: 'size-change', size: number): void
    (e: 'current-change', page: number): void
    (e: 'update:currentPage', page: number): void
    (e: 'update:pageSize', size: number): void
}>()

const container = ref<HTMLElement>()
const compact = useCompactWidth(container, 760)

// ==================== 计算属性 ====================
const { handleSizeChange, handleCurrentChange } = usePaginationEvents(() => props, emit)

/** 当前页码（兼容旧属性名） */
const currentPageValue = computed({
    get: () => props.currentPage ?? props.page ?? 1,
    set: (page: number) => {
        handleCurrentChange(page)
        emit('update:currentPage', page)
    },
})

/** 每页显示条数（兼容旧属性名） */
const pageSizeValue = computed({
    get: () => props.pageSize ?? props.page_size ?? 10,
    set: (size: number) => {
        handleSizeChange(size)
        emit('update:pageSize', size)
    },
})
</script>

<style lang="scss" scoped>
.xl-pagination-container {
    min-width: 0;
    margin-top: 16px;
}

.xl-pagination {
    justify-content: flex-end;
    flex-wrap: wrap;
    row-gap: 8px;
}

.xl-pagination--compact {
    --el-pagination-item-gap: 0px;
    --el-pagination-button-width-small: 28px;
    --el-pagination-button-height-small: 32px;

    justify-content: center;
    column-gap: 8px;

    :deep(.el-pagination__rightwrapper) {
        flex-basis: 100%;
        min-width: 0;
        justify-content: center;
    }

    :deep(.el-pager) {
        min-width: 0;
        flex-wrap: wrap;
        justify-content: center;
    }
}
</style>
