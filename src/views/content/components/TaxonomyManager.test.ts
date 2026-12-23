import { createRequire } from 'node:module'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createTaxonomy } from '@/api/taxonomy'
import TaxonomyManager from './TaxonomyManager.vue'

vi.mock('@/api/taxonomy', () => ({
    listTaxonomy: vi.fn().mockResolvedValue({ list: [], total: 0 }),
    getTagBusinessTypes: vi.fn().mockResolvedValue({ types: ['article'] }),
    createTaxonomy: vi.fn(),
}))
vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/logger', () => ({ Logger: { warn: vi.fn() } }))

it('共享标签保留业务类型去空格与数字状态，排序清空后不提交，零排序可提交', async () => {
    const { ElForm, ElFormItem, ElInput, ElInputNumber } = createRequire(import.meta.url)('element-plus') as typeof import('element-plus')
    const wrapper = mount(TaxonomyManager, {
        props: { kind: 'tag' },
        global: {
            components: { ElForm, ElFormItem, ElInput, ElInputNumber },
            directives: { permission: () => undefined },
            stubs: {
                PageHeading: true,
                xlProTable: { template: '<slot name="actions" />' },
                xlActionButton: { template: '<button class="create" />' },
                xlDrawer: { props: ['onConfirm'], template: '<section><slot /><button class="save" @click="onConfirm" /></section>' },
                ElSelect: { name: 'ElSelect', template: '<div />' },
                ElRadioGroup: { name: 'ElRadioGroup', template: '<div />' },
            },
        },
    })
    try {
        await wrapper.get('.create').trigger('click')
        await wrapper.getComponent(ElInput).get('input').setValue('文章')
        await wrapper.getComponent({ name: 'ElSelect' }).setValue('  article_review  ')
        await wrapper.getComponent({ name: 'ElRadioGroup' }).setValue(0)
        const sort = wrapper.getComponent(ElInputNumber).get('input')
        await sort.setValue('')
        await wrapper.get('.save').trigger('click')
        await flushPromises()
        expect(wrapper.getComponent(ElForm).vm.getField('sort')?.validateMessage).toBe('taxonomy.requiredSort')
        expect(createTaxonomy).not.toHaveBeenCalled()
        await sort.setValue('0')
        await wrapper.get('.save').trigger('click')
        await flushPromises()
        expect(createTaxonomy).toHaveBeenCalledWith('tag', { name: '文章', business_type: 'article_review', status: 0, sort: 0 })
    } finally {
        wrapper.unmount()
    }
})
