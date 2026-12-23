import { flushPromises, mount } from '@vue/test-utils'
import { ElTree, ElTreeSelect } from 'element-plus'
import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import DeptTreeSelect from './DeptTreeSelect.vue'
import { Logger } from '@/utils/logger'

const fetchDepartmentList = vi.hoisted(() => vi.fn().mockResolvedValue([{ id: 1, name: '市场部' }, { id: 2, name: '销售部' }]))
vi.mock('@/modules/department/service', () => ({ fetchDepartmentList }))

const global = { components: { ElTreeSelect } }

describe('DeptTreeSelect', () => {
    it('字符串部门 ID 在嵌套树中按数字选中，不可用的 ID 不参与选择，原始树不变', async () => {
        const tree = [
            { id: '0', name: '总部', children: [{ id: '12', name: '项目组' }, { id: ' ', name: '空白' }] },
            { id: 'invalid', name: '无效', children: [{ id: '13', name: '可选下级' }] },
            { id: '9007199254740993', name: '超出精度' },
            { id: -1, name: '负数' },
            { id: 1.5, name: '小数' },
        ]
        fetchDepartmentList.mockResolvedValueOnce(tree)
        const department = ref(0)
        const wrapper = mount(
            { components: { DeptTreeSelect }, setup: () => ({ department }), template: '<DeptTreeSelect v-model="department" :multiple="false" />' },
            { global, attachTo: document.body }
        )
        try {
            await flushPromises()
            expect(wrapper.getComponent(ElTreeSelect).props('data')).toMatchObject([{ id: 0, children: [{ id: 12 }] }, { id: 13, name: '可选下级' }])
            await wrapper.get('.el-select__wrapper').trigger('click')
            await flushPromises()
            await wrapper.getComponent(ElTree).findAll('.el-tree-node__content')[1].trigger('click')
            expect(department.value).toBe(12)
            expect(tree[0]).toMatchObject({ id: '0', children: [{ id: '12' }, { id: ' ' }] })
        } finally {
            wrapper.unmount()
        }
    })

    it('产品的单选部门保留零值，选择后回传单个 ID', async () => {
        const department = ref(0)
        const wrapper = mount(
            { components: { DeptTreeSelect }, setup: () => ({ department }), template: '<DeptTreeSelect v-model="department" :multiple="false" />' },
            { global, attachTo: document.body }
        )
        try {
            await flushPromises()
            expect(wrapper.getComponent(ElTreeSelect).props()).toMatchObject({ modelValue: 0, multiple: false, showCheckbox: false })
            await wrapper.get('.el-select__wrapper').trigger('click')
            await flushPromises()
            await wrapper.getComponent(ElTree).get('.el-tree-node__content').trigger('click')
            expect(department.value).toBe(1)
        } finally {
            wrapper.unmount()
        }
    })

    it('部门读取失败时结束加载并保留空选项', async () => {
        const error = new Error('Department list unavailable')
        fetchDepartmentList.mockRejectedValueOnce(error)
        const log = vi.spyOn(Logger, 'error').mockReturnValue(undefined)
        const wrapper = mount(DeptTreeSelect, { global })
        try {
            await flushPromises()
            expect(log).toHaveBeenCalledWith('获取部门树数据失败:', error)
            expect(wrapper.getComponent(ElTreeSelect).props()).toMatchObject({ loading: false, data: [] })
        } finally {
            log.mockRestore()
            wrapper.unmount()
        }
    })

    it('用于部门绑定时不提供根节点零值，仍可选择它的子部门', async () => {
        fetchDepartmentList.mockResolvedValueOnce([{ id: '0', name: '总部', children: [{ id: '12', name: '项目组' }] }])
        const wrapper = mount(
            { components: { DeptTreeSelect }, template: '<DeptTreeSelect positive-only :model-value="[0]" />' },
            { global }
        )
        await flushPromises()
        expect(wrapper.getComponent(ElTreeSelect).props('data')).toMatchObject([{ id: 12, name: '项目组' }])
        wrapper.unmount()
    })

    it('角色默认多选，保留已选部门且最后一项取消时回传空数组', async () => {
        fetchDepartmentList.mockResolvedValueOnce([{ id: '1', name: '市场部' }, { id: '2', name: '销售部' }])
        const departments = ref([1])
        const wrapper = mount(
            { components: { DeptTreeSelect }, setup: () => ({ departments }), template: '<DeptTreeSelect v-model="departments" />' },
            { global, attachTo: document.body }
        )
        try {
            await flushPromises()
            expect(wrapper.getComponent(ElTreeSelect).props()).toMatchObject({ modelValue: [1], multiple: true, showCheckbox: true })
            await wrapper.get('.el-select__wrapper').trigger('click')
            await flushPromises()
            const [first, second] = wrapper.getComponent(ElTree).findAll('input[type="checkbox"]')
            await second.setValue(true)
            await flushPromises()
            expect(departments.value).toEqual([1, 2])
            await first.setValue(false)
            await flushPromises()
            await second.setValue(false)
            await flushPromises()
            expect(departments.value).toEqual([])
        } finally {
            wrapper.unmount()
        }
    })
})
