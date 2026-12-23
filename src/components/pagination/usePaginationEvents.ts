import { getCurrentInstance } from 'vue'

export interface PaginationOptions {
    total: number
    currentPage?: number
    page?: number
    pageSize?: number
    pageSizeChange?: (size: number) => void
    pageChange?: (page: number) => void
}

interface PaginationEmit {
    (event: 'size-change', size: number): void
    (event: 'current-change', page: number): void
}

export function usePaginationEvents(getOptions: () => Pick<PaginationOptions, 'pageSizeChange' | 'pageChange'> | undefined, emit: PaginationEmit) {
    const instance = getCurrentInstance()

    // vnode.props 不参与响应式追踪，父级动态增删监听器后需要在分派时重新读取。
    const handleSizeChange = (size: number) => {
        const listeners = instance?.vnode.props
        if (listeners?.onSizeChange || listeners?.['onSize-change']) emit('size-change', size)
        else getOptions()?.pageSizeChange?.(size)
    }

    const handleCurrentChange = (page: number) => {
        const listeners = instance?.vnode.props
        if (listeners?.onCurrentChange || listeners?.['onCurrent-change']) emit('current-change', page)
        else getOptions()?.pageChange?.(page)
    }

    return { handleSizeChange, handleCurrentChange }
}
