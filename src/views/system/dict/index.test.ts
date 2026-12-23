import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: { value: 'zh-CN' }, t: (key: string) => key }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: () => null }) }))
vi.mock('@/composables/useDictOptions', () => ({ invalidateDictOptionsCache: vi.fn(), useDictOptions: () => ({ options: ref([]), tagMap: ref({}), load: vi.fn() }) }))
vi.mock('@/composables/useListPage', () => ({ useListPage: () => ({ loading: ref(false), items: ref([]), pagination: {}, getList: vi.fn(), handleSearch: vi.fn(), handleReset: vi.fn(), handleSortChange: vi.fn() }) }))
vi.mock('@/modules/system/service', () => ({ fetchDictTypeList: vi.fn(), fetchDictTypeDetail: vi.fn(), addDictType: vi.fn(), modifyDictType: vi.fn(), removeDictType: vi.fn(), fetchDictItemList: vi.fn(), addDictItem: vi.fn(), modifyDictItem: vi.fn(), removeDictItem: vi.fn() }))
import DictPage from './index.vue'

describe('dictionary tab content', () => {
    it('places the visible list within the corresponding tab panel', async () => {
        vi.mocked(fetchDictTypeList).mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 200 })
        const wrapper = mount(DictPage, { attachTo: document.body, global: { plugins: [ElementPlus], directives: { permission: () => undefined }, stubs: {
            XlProTable: { template: '<div data-list />' }, XlDrawer: true, XlActionButton: true, XlActionButtons: true, XlI18nInput: true,
        } } })
        await flushPromises()
        const typeList = wrapper.get('#pane-type [data-list]')
        expect(typeList.isVisible()).toBe(true)
        expect(wrapper.findAll('[data-list]')).toHaveLength(1)
        await wrapper.get('#tab-item').trigger('click')
        await flushPromises()
        expect(wrapper.get('#pane-item [data-list]').isVisible()).toBe(true)
        expect(typeList.isVisible()).toBe(false)
        expect(wrapper.findAll('[data-list]').filter((list) => list.isVisible())).toHaveLength(1)
        await wrapper.get('#tab-type').trigger('click')
        await flushPromises()
        expect(wrapper.get('#pane-type [data-list]').element).toBe(typeList.element)
        expect(typeList.isVisible()).toBe(true)
        expect(wrapper.get('#pane-item [data-list]').isVisible()).toBe(false)
        wrapper.unmount()
    })
})

import { fetchDictTypeList, fetchDictTypeDetail, modifyDictItem } from '@/modules/system/service'
import type { DictType, DictItem } from '@/types/system'

it('loads every type option independently of the table page and retains selection across list searches', async () => {
    const types = Array.from({ length: 201 }, (_, index) => ({ id: index + 1, type_code: `type_${index + 1}`, type_name: `Type ${index + 1}` })) as DictType[]
    vi.mocked(fetchDictTypeList)
        .mockResolvedValueOnce({ list: types.slice(0, 200), total: 201, page: 1, pageSize: 200 })
        .mockResolvedValueOnce({ list: types.slice(200), total: 201, page: 2, pageSize: 200 })
    const wrapper = mount(DictPage, {
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: {
                XlProTable: { template: '<div data-list />' },
                XlDrawer: true,
                XlActionButton: true,
                XlActionButtons: true,
                XlI18nInput: true,
            },
        },
    })
    await flushPromises()
    const vm = wrapper.vm as unknown as { typeOptions: DictType[]; selectedTypeCode: string; typeList: DictType[] }
    expect(vm.typeOptions).toHaveLength(201)
    expect(fetchDictTypeList).toHaveBeenCalledWith({ page: 2, per_page: 200 })
    vm.selectedTypeCode = 'type_201'
    vm.typeList = [types[0]]
    await flushPromises()
    expect(vm.selectedTypeCode).toBe('type_201')
    expect(vm.typeOptions).toHaveLength(201)
    wrapper.unmount()
})

it('keeps the second dictionary type identity and labels when the first request finishes last', async () => {
    const detail = (id: number, name: string): DictType => ({
        id,
        type_name: name,
        type_code: name.toLowerCase(),
        type_name_i18n: { 'en-US': name },
        is_system: 0,
        status: 1,
        sort: 0,
    })
    let resolveFirst!: (value: DictType) => void
    vi.mocked(fetchDictTypeList).mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 10 })
    vi.mocked(fetchDictTypeDetail)
        .mockReturnValueOnce(
            new Promise((resolve) => {
                resolveFirst = resolve
            })
        )
        .mockResolvedValueOnce(detail(2, 'Second'))
    const wrapper = mount(DictPage, {
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: {
                XlProTable: true,
                XlDrawer: true,
                XlActionButton: true,
                XlActionButtons: true,
                XlI18nInput: true,
            },
        },
    })
    try {
        const vm = wrapper.vm as unknown as {
            openEditTypeDrawer(row: { id: number }): Promise<void>
            currentTypeId: number
            typeFormData: DictType
        }
        const first = vm.openEditTypeDrawer({ id: 1 })
        await vm.openEditTypeDrawer({ id: 2 })
        resolveFirst(detail(1, 'First'))
        await first
        expect(vm.currentTypeId).toBe(2)
        expect(vm.typeFormData).toMatchObject({ type_code: 'second', type_name_i18n: { 'en-US': 'Second', 'zh-CN': '' } })
    } finally {
        wrapper.unmount()
    }
})

it.each([
    { type_code: 'common_status', value: 0, sort: null },
    { type_code: 'custom_code', value: '001', sort: 0 },
])('编辑 $type_code 保留值 $value 的 JSON 类型和排序值 $sort', async ({ type_code, value, sort }) => {
    vi.mocked(fetchDictTypeList).mockResolvedValue({ list: [], total: 0, page: 1, pageSize: 10 })
    const wrapper = mount(DictPage, { global: {
        plugins: [ElementPlus],
        directives: { permission: () => undefined },
        stubs: {
            XlProTable: true, XlDrawer: { template: '<div><slot /></div>' },
            XlActionButton: true, XlActionButtons: true, XlI18nInput: true,
        },
    } })
    try {
        const vm = wrapper.vm as unknown as {
            openEditItemDrawer(row: DictItem): Promise<void>
            submitItemForm(): Promise<void>
        }
        await vm.openEditItemDrawer({
            id: 8, type_code, value, label: '测试', label_i18n: { 'zh-CN': '测试' },
            is_default: 0, is_system: 0, status: 1, sort: 10,
        })
        await wrapper.findAll('.el-input-number input').at(-1)?.setValue(sort === null ? '' : String(sort))
        await wrapper.findAll('.el-switch').at(-1)?.trigger('click')
        await vm.submitItemForm()
        expect(modifyDictItem).toHaveBeenCalledWith(expect.objectContaining({ id: 8, type_code, value, sort, status: 0 }))
    } finally {
        wrapper.unmount()
    }
})
