import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import CollapsibleSearchBtn from './index.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const global = { plugins: [ElementPlus], stubs: { IEpArrowDown: true, IEpArrowUp: true } }

describe('CollapsibleSearchBtn', () => {
    it('提交一次查询，展开与重置不会提交，并保留组件事件', async () => {
        const submit = vi.fn()
        const reset = vi.fn()
        const wrapper = mount(
            {
                components: { CollapsibleSearchBtn },
                setup: () => ({ submit, reset }),
                template: `<form @submit.prevent="submit">
                <div id="searchForm">
                    <div class="el-col">A</div><div class="el-col">B</div>
                    <CollapsibleSearchBtn :max-show="1" @reset="reset" />
                </div>
            </form>`,
            },
            {
                attachTo: document.body,
                global,
            }
        )
        try {
            await flushPromises()
            const component = wrapper.getComponent(CollapsibleSearchBtn)
            const [search, clear, expand] = wrapper.findAll('.xl-search-btn > button')
            expect(search.attributes('type')).toBe('submit')
            await search.trigger('click')
            expect(component.emitted('search')).toHaveLength(1)
            expect(expand.element.tagName).toBe('BUTTON')
            expect(expand.attributes('aria-expanded')).toBe('false')
            expect(wrapper.findAll('.el-col')[1].classes()).toContain('xl-display-none')
            await expand.trigger('click')
            expect(expand.attributes('aria-expanded')).toBe('true')
            expect(wrapper.findAll('.el-col')[1].classes()).not.toContain('xl-display-none')
            await clear.trigger('click')
            expect(reset).toHaveBeenCalledTimes(1)
            expect(submit).toHaveBeenCalledTimes(1)
        } finally {
            wrapper.unmount()
        }
    })

    it('受控折叠只发出更新请求，由父级决定状态，不查询表单 DOM', async () => {
        const form = document.createElement('form')
        const query = vi.spyOn(form, 'querySelectorAll')
        const wrapper = mount(CollapsibleSearchBtn, {
            attachTo: document.body,
            props: { expanded: false, collapsible: true, modelRef: form },
            global,
        })
        try {
            await flushPromises()
            expect(wrapper.vm.btnRef).toBe(wrapper.element)
            const expand = wrapper.get('.xl-collapsible')
            expect(expand.isVisible()).toBe(true)
            await expand.trigger('click')
            expect(wrapper.emitted('update:expanded')).toEqual([[true]])
            expect(expand.attributes('aria-expanded')).toBe('false')
            await wrapper.setProps({ expanded: true })
            expect(expand.attributes('aria-expanded')).toBe('true')
            await expand.trigger('click')
            expect(wrapper.emitted('update:expanded')).toEqual([[true], [false]])
            await wrapper.setProps({ collapsible: false })
            expect(expand.isVisible()).toBe(false)
            expect(query).not.toHaveBeenCalled()
        } finally {
            wrapper.unmount()
            query.mockRestore()
        }
    })

    it('旧调用监听 search 时不会再提交表单，无 reset 监听时仍重置 modelRef', async () => {
        const form = document.createElement('form')
        const submit = vi.fn((event: Event) => event.preventDefault())
        const search = vi.fn()
        const resetFields = vi.fn()
        form.addEventListener('submit', submit)
        document.body.appendChild(form)
        form.innerHTML = '<div class="custom-field"></div><div class="custom-field"></div>'
        const wrapper = mount(CollapsibleSearchBtn, {
            attachTo: form,
            props: { modelRef: { $el: form, resetFields }, maxShow: 1, nodeName: '.custom-field', onSearch: search },
            global,
        })
        try {
            await flushPromises()
            expect(form.querySelectorAll('.custom-field')[1].classList.contains('xl-display-none')).toBe(true)
            const [find, reset] = wrapper.findAll('button')
            await find.trigger('click')
            expect(search).toHaveBeenCalledTimes(1)
            expect(submit).not.toHaveBeenCalled()
            await reset.trigger('click')
            expect(wrapper.emitted('reset')).toHaveLength(1)
            expect(resetFields).toHaveBeenCalledTimes(1)
        } finally {
            wrapper.unmount()
            form.remove()
        }
    })

    it('切换至受控模式时恢复先前隐藏的字段，保留页面自身的隐藏状态', async () => {
        const form = document.createElement('form')
        form.innerHTML = '<div>A</div><div>B</div><div class="xl-display-none">C</div>'
        const wrapper = mount(CollapsibleSearchBtn, { props: { modelRef: form, nodeName: 'div', maxShow: 1 }, global })
        try {
            await flushPromises()
            expect(form.children[1].classList.contains('xl-display-none')).toBe(true)
            await wrapper.setProps({ expanded: false, collapsible: true })
            expect(form.children[1].classList.contains('xl-display-none')).toBe(false)
            expect(form.children[2].classList.contains('xl-display-none')).toBe(true)
        } finally {
            wrapper.unmount()
        }
    })
})
