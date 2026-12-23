import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ElementPlus from 'element-plus'
import { expect, it, vi } from 'vitest'
import { i18n } from '@/locales'
import FilePage from './index.vue'

vi.mock('@/utils/auth', () => ({ hasPermission: () => true }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: vi.fn() }) }))
vi.mock('../composables/useFileExport', () => ({ useFileExport: () => ({ exporting: false }) }))
vi.mock('@/modules/system/service', () => ({
    fetchSystemFileFolderTree: async () => [
        { id: 1, name: 'unknown' },
        { id: 2, name: 'empty', total_size: 0 },
    ],
    fetchSystemFileList: async () => ({
        list: [
            { id: 3, name: 'full', item_type: 'folder', size: 0, total_size: 2048 },
            { id: 4, name: 'legacy', item_type: 'folder', size: 10 },
            { id: 1, origin_name: 'book.pdf', file_type: 2, size: 512 },
            { id: 2, origin_name: 'empty.txt', file_type: 7, size: 0 },
        ],
        total: 4,
    }),
}))

it('切换到列表后按文件夹的统计值展示大小，区分未统计、空目录和同 ID 文件', async () => {
    vi.useFakeTimers()
    const initialLocale = i18n.global.locale.value
    const wrapper = mount(FilePage, {
        global: {
            plugins: [ElementPlus, i18n],
            directives: { permission: {} },
            stubs: {
                FileSidebar: true,
                FileGrid: true,
                FileUploadQueue: true,
                FileDetailDrawer: true,
                ConfirmDeleteByNameDialog: true,
                ElDialog: true,
                ElDrawer: true,
                XlProTable: {
                    props: ['columns', 'data'],
                    template: `<table>
                        <tr v-for="row in data" :key="row.list_key">
                            <td>{{ row.origin_name }}</td>
                            <td v-for="column in columns.filter(c => c.prop === 'file_type' || c.prop === 'size')" :key="column.prop">{{ column.formatter(row) }}</td>
                        </tr>
                    </table>`,
                },
            },
        },
    })
    try {
        const grid = wrapper.get('button[aria-label="平铺"]')
        const list = wrapper.get('button[aria-label="列表"]')
        expect(grid.attributes('aria-pressed')).toBe('true')
        await list.trigger('click')
        expect(list.attributes('aria-pressed')).toBe('true')
        expect(grid.attributes('aria-pressed')).toBe('false')
        await vi.advanceTimersByTimeAsync(400)
        const readRows = () => wrapper.findAll('tr').map((row) => row.findAll('td').map((cell) => cell.text()))
        expect(readRows()).toEqual([
            ['unknown', '文件夹', '-'],
            ['empty', '文件夹', '0 B'],
            ['full', '文件夹', '2.00 KB'],
            ['legacy', '文件夹', '-'],
            ['book.pdf', 'PDF', '512 B'],
            ['empty.txt', '文本', '0 B'],
        ])
        i18n.global.locale.value = 'en-US'
        await nextTick()
        expect(readRows()[0]).toEqual(['unknown', 'Folder', '-'])
        expect(list.attributes('aria-label')).toBe('List')
    } finally {
        wrapper.unmount()
        i18n.global.locale.value = initialLocale
        vi.useRealTimers()
    }
})
