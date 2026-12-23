import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import RoleBindingTransfer from './RoleBindingTransfer.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

it.each([undefined, 'push'] as const)('角色搜索与穿梭框保留目标排序 %s，不直接修改已选项', async (targetOrder) => {
    const selection = [2]
    const wrapper = mount(RoleBindingTransfer, {
        props: {
            modelValue: selection,
            options: [{ id: 2, name: 'editor', code: 'edit' }],
            searching: false,
            targetOrder,
        },
        global: { plugins: [ElementPlus] },
    })
    try {
        const input = wrapper.get('input[placeholder="permission.common.searchRoles"]')
        await input.setValue('owner')
        await input.trigger('keydown.enter')
        expect(wrapper.emitted('search')).toEqual([['owner']])
        expect(wrapper.getComponent({ name: 'ElTransfer' }).props('targetOrder')).toBe(targetOrder ?? 'original')
        const panels = wrapper.findAll('.el-transfer-panel')
        expect(panels[1].text()).toContain('editor')
        await panels[1].get('.el-transfer-panel__item input').setValue(true)
        await wrapper.get('.el-transfer__buttons button').trigger('click')
        expect(wrapper.emitted('update:modelValue')).toEqual([[[]]])
        expect(selection).toEqual([2])
    } finally {
        wrapper.unmount()
    }
})
