<template>
    <div ref="btnRef" class="xl-search-btn">
        <el-button type="primary" native-type="submit" @click="handleSearch" :disabled="loading">{{ t('common.actions.search') }}</el-button>
        <el-button v-if="withReset" native-type="button" @click="handleReset" :disabled="loading">{{ t('common.actions.reset') }}</el-button>
        <el-button v-show="showCollapsible" class="xl-collapsible" type="primary" link native-type="button" :aria-expanded="isExpanded" @click="toggleCollapse">
            {{ isExpanded ? t('common.actions.collapse') : t('common.actions.expand') }}
            <el-icon>
                <i-ep-arrow-down v-show="!isExpanded" />
                <i-ep-arrow-up v-show="isExpanded" />
            </el-icon>
        </el-button>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, watchPostEffect, inject, getCurrentInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { formContextKey, type FormInstance } from 'element-plus'
import { Logger } from '@/utils/logger'

const formContext = inject(formContextKey, undefined)

// ==================== Props 定义 ====================
interface Props {
    /** 传入时由父组件控制展开状态和字段可见性 */
    expanded?: boolean
    /** 受控模式下是否显示展开按钮 */
    collapsible?: boolean
    /** 最大显示的表单项数量，超过此数量将显示折叠/展开按钮 */
    maxShow?: number
    /** 加载状态，控制按钮是否禁用 */
    loading?: boolean
    /** 表单项选择器，用于查找需要控制的表单项 */
    nodeName?: string
    /** 表单引用对象，用于获取表单元素或调用 resetFields 方法 */
    modelRef?: FormInstance | Record<string, unknown> | HTMLElement | null
    /** 是否显示重置按钮 */
    withReset?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    expanded: undefined,
    collapsible: false,
    maxShow: 3,
    loading: false,
    nodeName: '#searchForm > .el-col',
    modelRef: null,
    withReset: true,
})

const emit = defineEmits<{
    search: []
    reset: []
    'update:expanded': [expanded: boolean]
}>()

const { t } = useI18n()
const instance = getCurrentInstance()

// ==================== 响应式数据 ====================
const localExpanded = ref(false)
const fieldCount = ref(0)
const btnRef = ref<HTMLDivElement | null>(null)
defineExpose({ btnRef })

// ==================== 计算属性 ====================
const isControlled = computed(() => props.expanded !== undefined)
const isExpanded = computed(() => props.expanded ?? localExpanded.value)
const showCollapsible = computed(() => (isControlled.value ? props.collapsible : props.maxShow > 0 && fieldCount.value > props.maxShow))

// ==================== 方法 ====================
/**
 * 处理查询按钮点击
 */
const handleSearch = (event: MouseEvent) => {
    // 旧入口通过 search 事件查询，避免点击后再触发表单提交。
    if (instance?.vnode.props?.onSearch) event.preventDefault()
    emit('search')
}

/**
 * 切换折叠/展开状态
 */
const toggleCollapse = () => {
    if (isControlled.value) {
        emit('update:expanded', !isExpanded.value)
    } else {
        localExpanded.value = !localExpanded.value
    }
}

/**
 * 重置表单
 * 优先通知父级处理，未监听 reset 时使用 modelRef 的 resetFields 方法
 */
const handleReset = () => {
    emit('reset')
    if (instance?.vnode.props?.onReset) {
        return
    }
    if (props.modelRef && 'resetFields' in props.modelRef && typeof props.modelRef.resetFields === 'function') {
        props.modelRef.resetFields()
    } else {
        Logger.warn('collapsibleSearchBtn: reset 未监听且 modelRef 无 resetFields 方法')
    }
}

const formElement = (target: unknown) => {
    if (target instanceof HTMLElement) return target
    if (target && typeof target === 'object' && '$el' in target && target.$el instanceof HTMLElement) return target.$el
    return null
}

// 只有旧表单由按钮管理字段。切换模式或卸载时恢复本组件隐藏的字段。
watchPostEffect((onCleanup) => {
    if (isControlled.value || !btnRef.value) return
    const container = formElement(props.modelRef) ?? formElement(formContext) ?? btnRef.value.closest('form') ?? btnRef.value.parentElement
    if (!container) return

    const fields = container.querySelectorAll<HTMLElement>(props.nodeName)
    fieldCount.value = fields.length
    if (localExpanded.value || props.maxShow <= 0) return
    const hidden = Array.from(fields)
        .slice(props.maxShow)
        .filter((field) => !field.classList.contains('xl-display-none'))
    hidden.forEach((field) => field.classList.add('xl-display-none'))
    onCleanup(() => hidden.forEach((field) => field.classList.remove('xl-display-none')))
})
</script>

<style lang="scss" scoped>
.xl-search-btn {
    display: flex;
    justify-content: flex-end;
    align-items: flex-start;
    flex: 1;
    padding-right: 12px;
    min-width: 200px;
    margin-bottom: 18px; /* Match el-form-item margin-bottom */
}
</style>
