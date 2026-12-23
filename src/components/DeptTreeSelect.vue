<template>
    <el-tree-select
        v-model="selectedIds"
        :data="deptTreeData"
        :props="treeProps"
        :placeholder="placeholder"
        :multiple="isMultiple"
        collapse-tags
        collapse-tags-tooltip
        :loading="loading"
        check-strictly
        :show-checkbox="isMultiple"
        node-key="id"
        :render-after-expand="false"
        style="width: 100%"
    />
</template>

<script setup lang="ts" generic="Multiple extends boolean = true">
import { ref, computed, onMounted } from 'vue'
import { fetchDepartmentList } from '@/modules/department/service'
import { departmentSelectionTree } from '@/modules/department/selection'
import type { Department } from '@/types/department'
import { Logger } from '@/utils/logger'

type DepartmentSelection = Multiple extends true ? number[] : number

// 显式保留运行时的 Number / Array 校验及布尔属性转换，泛型负责约束两者的对应关系。
interface Props {
    modelValue?: (number | number[]) & DepartmentSelection
    placeholder?: string
    multiple?: boolean & Multiple
    positiveOnly?: boolean
}

const props = withDefaults(defineProps<Props>(), {
    placeholder: '请选择部门',
    multiple: undefined,
})

const emit = defineEmits<{
    (e: 'update:modelValue', value: DepartmentSelection): void
}>()

const departments = ref<Department[]>([])
const deptTreeData = computed(() => departmentSelectionTree(departments.value, props.positiveOnly))
const loading = ref(false)

const treeProps = {
    label: 'name',
    children: 'children',
}

const isMultiple = computed(() => props.multiple ?? true)
const selectedIds = computed({
    get: () => props.modelValue ?? (isMultiple.value ? [] : undefined),
    set: (value: DepartmentSelection) => emit('update:modelValue', value),
})

const fetchDeptTree = async () => {
    loading.value = true
    try {
        departments.value = await fetchDepartmentList()
    } catch (error) {
        Logger.error('获取部门树数据失败:', error)
        departments.value = []
    } finally {
        loading.value = false
    }
}

onMounted(() => {
    fetchDeptTree()
})
</script>
