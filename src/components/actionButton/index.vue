<template>
    <span class="xl-action-button-wrapper">
        <el-tooltip v-if="tooltipContent" :content="tooltipContent" placement="top">
            <span class="xl-action-button-tooltip-trigger" :class="{ 'is-disabled': disabled }">
                <el-button v-bind="buttonAttrs" @click="handleClick">
                    <el-icon v-if="shouldShowIcon">
                        <xl-icon :icon="resolvedButtonInfo?.icon || ''" />
                    </el-icon>
                    <span v-if="shouldShowText">{{ displayText }}</span>
                </el-button>
            </span>
        </el-tooltip>
        <el-button v-else v-bind="buttonAttrs" @click="handleClick">
            <el-icon v-if="shouldShowIcon">
                <xl-icon :icon="resolvedButtonInfo?.icon || ''" />
            </el-icon>
            <span v-if="shouldShowText">{{ displayText }}</span>
        </el-button>
    </span>
</template>

<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import type { ButtonProps } from 'element-plus'
import type { ButtonPermissionInfo } from '@/modules/auth/permission'
import { Icon as XlIcon } from '@iconify/vue'
import { usePermission } from '@/composables/usePermission'

defineOptions({
    inheritAttrs: false,
})

type ButtonInfo = Partial<ButtonPermissionInfo>

interface Props {
    buttonInfo?: ButtonInfo | null
    /**
     * 权限按钮 code，传入后内部自动解析为 buttonInfo。
     * 优先级高于 buttonInfo。
     */
    code?: string
    text?: string
    showText?: boolean
    showTooltip?: boolean
    showIcon?: boolean
    type?: ButtonProps['type']
    link?: boolean
    size?: ButtonProps['size']
    disabled?: boolean
    loading?: boolean
    tooltipContent?: string
}

const props = withDefaults(defineProps<Props>(), {
    buttonInfo: null,
    code: '',
    text: '',
    showText: true,
    showTooltip: false,
    showIcon: true,
    // 未传时由 ElButton 继承上层表单的禁用状态。
    disabled: undefined,
})

const { getButtonInfoFull } = usePermission()

const resolvedButtonInfo = computed<ButtonInfo | null>(() => {
    if (props.code) {
        return getButtonInfoFull(props.code)
    }
    return props.buttonInfo
})

const emit = defineEmits<{
    (e: 'click', event: MouseEvent): void
}>()
const attrs = useAttrs()

const buttonAttrs = computed(() => {
    const result = { ...attrs }
    if (!result['aria-label'] && !result['aria-labelledby']) result['aria-label'] = displayText.value

    delete result.class
    delete result.style
    return { ...result, type: props.type, link: props.link, size: props.size, disabled: props.disabled, loading: props.loading }
})

const hasIcon = computed(() => {
    const icon = resolvedButtonInfo.value?.icon
    return !!(icon && icon.trim() !== '')
})

const shouldShowIcon = computed(() => {
    return props.showIcon && hasIcon.value
})

const shouldShowText = computed(() => {
    if (props.showText) return true
    return !shouldShowIcon.value
})

const displayText = computed(() => props.text || resolvedButtonInfo.value?.title || '')

const shouldShowTooltip = computed(() => {
    return props.showTooltip && !props.showText && shouldShowIcon.value && !shouldShowText.value
})

const tooltipContent = computed(() => {
    if (props.tooltipContent) return props.tooltipContent
    return shouldShowTooltip.value ? displayText.value : ''
})

const handleClick = (event: MouseEvent) => {
    emit('click', event)
}
</script>

<style lang="scss" scoped>
.xl-action-button-wrapper {
    display: inline-flex;
    vertical-align: middle;
    align-items: center;

    :deep(.el-button.is-link),
    :deep(.el-button.is-text) {
        border-color: transparent !important;
        box-shadow: none !important;
    }
}
.xl-action-button-tooltip-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: fit-content;

    &.is-disabled {
        cursor: not-allowed;
    }
}
</style>
