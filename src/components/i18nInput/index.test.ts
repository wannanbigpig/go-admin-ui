import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { ElButton, ElInput, ElTag } from 'element-plus'
import { describe, expect, it, vi } from 'vitest'
import I18nInput from './index.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const localeSettings = vi.hoisted(() => ({ enabled: true }))
vi.mock('@/locales', () => ({
    get ENABLE_I18N() {
        return localeSettings.enabled
    },
    DEFAULT_LOCALE: 'zh-CN',
    LOCALE_OPTIONS: [{ value: 'zh-CN', label: '中文' }, { value: 'en-US', label: 'English' }],
}))

const DialogStub = defineComponent({
    props: ['modelValue'],
    setup(props, { slots }) {
        return () => props.modelValue ? h('section', [slots.default?.(), slots.footer?.()]) : null
    },
})

describe('i18n field labels', () => {
    it.each([
        { maxlength: '12', limit: 12 },
        { maxlength: 8, limit: 8 },
        { maxlength: undefined, limit: 60 },
    ])('多语言弹窗中每个输入框与字数提示均使用上限 $limit', async ({ maxlength, limit }) => {
        const wrapper = mount(I18nInput, {
            props: { modelValue: { 'zh-CN': '菜单', 'en-US': 'Menu' }, maxlength },
            global: { components: { ElInput, ElButton, ElTag }, stubs: { ElDialog: DialogStub } },
        })
        try {
            await wrapper.get('button').trigger('click')
            const inputs = wrapper.findAll<HTMLInputElement>('.xl-i18n-input-list input')
            expect(inputs.map((input) => input.element.maxLength)).toEqual([limit, limit])
            expect(wrapper.findAll('.xl-i18n-input-list .el-input__count-inner').map((counter) => counter.text())).toEqual([`2 / ${limit}`, `4 / ${limit}`])
            await inputs[0].setValue('新菜单')
            expect(wrapper.emitted('update:modelValue')).toBeUndefined()
            await wrapper.get('section button.el-button--primary').trigger('click')
            expect(wrapper.emitted('update:modelValue')).toEqual([[{ 'zh-CN': '新菜单', 'en-US': 'Menu' }]])
        } finally {
            wrapper.unmount()
        }
    })

    it('单语言直接编辑仅在调用方指定时限制长度，保留其他语言值', async () => {
        localeSettings.enabled = false
        const wrapper = mount(I18nInput, {
            props: { modelValue: { 'en-US': 'Menu' } },
            global: { components: { ElInput, ElButton, ElTag }, stubs: { ElDialog: DialogStub } },
        })
        try {
            const input = wrapper.get<HTMLInputElement>('input')
            expect(input.attributes('maxlength')).toBeUndefined()
            await wrapper.setProps({ maxlength: '12' })
            expect(input.element.maxLength).toBe(12)
            await input.setValue('菜单')
            expect(wrapper.emitted('update:modelValue')).toEqual([[{ 'zh-CN': '菜单', 'en-US': 'Menu' }]])
        } finally {
            localeSettings.enabled = true
            wrapper.unmount()
        }
    })

    it('associates each visible language label with a unique input across editor instances', async () => {
        const wrapper = mount(defineComponent({
            setup: () => () => h('div', [h(I18nInput, { modelValue: {} }), h(I18nInput, { modelValue: {} })]),
        }), { global: { components: { ElInput, ElButton, ElTag }, stubs: { ElDialog: DialogStub } } })
        for (const editor of wrapper.findAllComponents(I18nInput)) {
            await editor.get('button').trigger('click')
        }
        const labels = wrapper.findAll('label')
        expect(labels.map((label) => label.text())).toEqual(['中文', 'English', '中文', 'English'])
        const ids = labels.map((label) => label.attributes('for'))
        expect(new Set(ids).size).toBe(4)
        for (const id of ids) {
            expect(wrapper.findAll('input').some((input) => input.attributes('id') === id)).toBe(true)
        }
        wrapper.unmount()
    })
})
