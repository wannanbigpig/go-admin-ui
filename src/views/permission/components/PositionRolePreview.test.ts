import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { PositionRolePreview as RolePreview } from '@/api/position'
import { localeMessages } from '@/locales'
import PositionRolePreview from './PositionRolePreview.vue'

const reviewer: RolePreview = {
    id: 9,
    code: 'reviewer',
    name: '复核员',
    status: 0,
    data_scope: 5,
    departments: [
        { id: 1, name: '业务部' },
        { id: 2, name: '技术部' },
    ],
    menus: [
        { id: 1, title: '查看', code: 'report:read', type: 3, status: 1 },
        { id: 2, title: '报表', code: 'report', type: 2, status: 1 },
        { id: 3, title: '', code: 'report:export', type: 3, status: 0 },
        { id: 4, title: '归档', code: 'archive', type: 1, status: 0 },
    ],
}

const observer: RolePreview = {
    id: 10,
    code: 'observer',
    name: '观察员',
    status: 1,
    data_scope: 99,
    departments: [],
    menus: [],
}

function mountPreview(roles: RolePreview[]) {
    const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages: localeMessages })
    const wrapper = mount(PositionRolePreview, {
        props: { roles, loading: false, failed: false },
        global: {
            plugins: [i18n],
            stubs: {
                ElAlert: true,
                ElSkeleton: true,
                ElTag: { template: '<span><slot /></span>' },
                ElButton: { template: '<button><slot /></button>' },
            },
        },
    })
    return { wrapper, i18n }
}

describe('岗位角色预览', () => {
    it('切换语言和角色时保留菜单顺序、部门范围、禁用文案和空组占位', async () => {
        const { wrapper, i18n } = mountPreview([reviewer, observer])
        const details = () => wrapper.findAll('article').map((article) => article.findAll('dt, dd').map((item) => item.text()))

        expect(wrapper.get('section').attributes('aria-label')).toBe('岗位授予的角色')
        expect(wrapper.findAll('h4').map((heading) => heading.text())).toEqual(['复核员 禁用', '观察员'])
        expect(details()).toEqual([
            ['数据权限', '自定义部门 (业务部, 技术部)', '菜单', '报表, 归档（禁用）', '按钮', '查看, report:export（禁用）'],
            ['数据权限', '未知', '菜单', '—', '按钮', '—'],
        ])

        i18n.global.locale.value = 'en-US'
        await nextTick()
        expect(wrapper.get('section').attributes('aria-label')).toBe('Roles granted by this position')
        expect(wrapper.findAll('h4').map((heading) => heading.text())).toEqual(['复核员 Disabled', '观察员'])
        expect(details()).toEqual([
            ['Data Scope', 'Custom Departments (业务部, 技术部)', 'Menus', '报表, 归档 (disabled)', 'Actions', '查看, report:export (disabled)'],
            ['Data Scope', 'Unknown', 'Menus', '—', 'Actions', '—'],
        ])

        await wrapper.setProps({ roles: [{ ...observer, data_scope: 4 }] })
        expect(details()).toEqual([['Data Scope', 'Self Only', 'Menus', '—', 'Actions', '—']])
        wrapper.unmount()
    })

    it('显示空状态，预览失败时通过原按钮发出重试事件', async () => {
        const { wrapper } = mountPreview([])
        expect(wrapper.text()).toContain('未绑定角色')

        await wrapper.setProps({ failed: true })
        expect(wrapper.text()).toContain('无法加载所选角色的权限预览。')
        const retry = wrapper.get('button')
        expect(retry.text()).toBe('重试')
        await retry.trigger('click')
        expect(wrapper.emitted('retry')).toEqual([[]])

        await wrapper.setProps({ failed: false, loading: true })
        expect(wrapper.text()).not.toContain('未绑定角色')
        wrapper.unmount()
    })
})
