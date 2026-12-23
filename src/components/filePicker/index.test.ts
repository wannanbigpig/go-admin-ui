import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import ElementPlus, { ElMessage, ElPagination, ElTree } from 'element-plus'
import type { UploadOptions, UploadTask } from '@/composables/useFileUpload'
import FilePicker from './index.vue'

vi.mock('@/utils/auth', () => ({ hasPermission: (code: string) => code === 'file:create' && mocks.canUpload }))
const mocks = vi.hoisted(() => ({ canUpload: true, folders: vi.fn().mockResolvedValue([]), list: vi.fn(), upload: vi.fn() }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/modules/system/service', () => ({ fetchSystemFileList: mocks.list, fetchSystemFileFolderTree: mocks.folders }))
vi.mock('@/composables/useFileUpload', () => ({
    useFileUpload: () => {
        const uploadTasks = ref<UploadTask[]>([])
        return {
            uploadTasks,
            uploading: computed(() => uploadTasks.value.some((task) => task.status === 'pending')),
            createUploadTask: (file: File) => ({ id: file.name, name: file.name, status: 'pending', progress: 0 }),
            clearTasks: () => {
                uploadTasks.value = []
            },
            runUploadQueue: async (tasks: UploadTask[], options: UploadOptions) => {
                const results = await mocks.upload(tasks)
                tasks.forEach((task, index) => {
                    task.status = 'success'
                    options.onResult?.(results[index])
                })
            },
        }
    },
}))

const first = { id: 1, uuid: 'a', origin_name: 'a.png', mime_type: 'image/png', size: 20 }
const second = { ...first, id: 2, uuid: 'b', origin_name: 'b.png' }
let wrapper: VueWrapper
afterEach(() => {
    wrapper?.unmount()
    mocks.upload.mockReset()
    vi.restoreAllMocks()
})

const open = async () => {
    await wrapper.get('.file-picker-trigger').trigger('click')
    await flushPromises()
}
const render = async (multiple = false) => {
    mocks.list.mockResolvedValue({ list: [first], total: 1 })
    wrapper = mount(FilePicker, {
        props: { modelValue: multiple ? [] : null, multiple, articleAttachable: true, accept: multiple ? '' : 'image/png' },
        global: { plugins: [ElementPlus], stubs: { teleport: true, ElTree: true, AuthenticatedFileImage: true, IEpPlus: true } },
    })
    await open()
}
const upload = async (...names: string[]) => {
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { configurable: true, value: names.map((name) => new File(['file'], name, { type: 'image/png' })) })
    await input.trigger('change')
    await flushPromises()
}
const confirm = () => wrapper.get('.el-dialog__footer .el-button--primary')
const cancel = () => wrapper.get('.el-dialog__footer button:first-of-type').trigger('click')

it('仅浏览用户可以选择已有图片，不能点击或拖放上传', async () => {
    mocks.canUpload = false
    try {
        await render()
        expect(wrapper.find('.file-picker-dropzone').exists()).toBe(false)
        expect(wrapper.find('input[type="file"]').exists()).toBe(false)
        await wrapper.get('.file-picker-grid-card').trigger('click')
        await confirm().trigger('click')
        expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(first)]])
    } finally {
        mocks.canUpload = true
    }
})

it.each(['成功', '失败'])('重开选择器后旧目录请求%s不替换目录或刷新已选文件', async (result) => {
    const pending = Promise.withResolvers<{ id: number; name: string }[]>()
    const folders = [{ id: 2, name: '新目录' }]
    mocks.folders.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(folders)
    await render()
    await cancel()
    await open()
    await wrapper.get('.file-picker-grid-card').trigger('click')
    expect(confirm().attributes('disabled')).toBeUndefined()
    mocks.list.mockClear()

    if (result === '成功') pending.resolve([{ id: 1, name: '旧目录' }])
    else pending.reject(new Error('旧目录加载失败'))
    await flushPromises()
    expect(wrapper.getComponent(ElTree).props('data')).toMatchObject([{ children: folders }])
    expect(mocks.list).not.toHaveBeenCalled()
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(first)]])
})

it('目录慢于搜索时，保留搜索结果和手动选择', async () => {
    const pending = Promise.withResolvers<[]>()
    mocks.folders.mockReturnValueOnce(pending.promise)
    await render()
    mocks.list.mockResolvedValueOnce({ list: [second], total: 1 })
    await wrapper.get('.file-picker-toolbar input').setValue('b.png')
    await wrapper.get('.file-picker-toolbar .el-button--primary').trigger('click')
    await flushPromises()
    await wrapper.get('.file-picker-grid-card').trigger('click')
    expect(confirm().attributes('disabled')).toBeUndefined()
    pending.resolve([])
    await flushPromises()
    expect(wrapper.get('.file-picker-grid-card.is-selected').text()).toContain(second.origin_name)
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(second)]])
})

it('上传图片只预选，确认时仅触发一次正文插入事件', async () => {
    await render()
    mocks.upload.mockResolvedValueOnce([second])
    mocks.list.mockResolvedValueOnce({ list: [second, first], total: 2 })
    await upload(second.origin_name)
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.get('.file-picker-grid-card.is-selected').text()).toContain(second.origin_name)
    await confirm().trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['b']])
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(second)]])
    mocks.list.mockResolvedValueOnce({ list: [second], total: 1 })
    await open()
    expect(confirm().attributes('disabled')).toBeDefined()
    expect(wrapper.find('.file-picker-grid-card.is-selected').exists()).toBe(false)
})

it('取消上传后的选择不修改正文，重开仍可双击已有图片', async () => {
    await render()
    mocks.upload.mockResolvedValueOnce([second])
    await upload(second.origin_name)
    await cancel()
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await open()
    expect(confirm().attributes('disabled')).toBeDefined()
    await wrapper.get('.file-picker-grid-card').trigger('dblclick')
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(first)]])
})

it('上传后可一次确认本页原勾选和不在当前页的上传结果', async () => {
    await render(true)
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    mocks.upload.mockResolvedValueOnce([second])
    await upload(second.origin_name)
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(1)
    expect(wrapper.get('.file-picker-pending').text()).toContain(second.origin_name)
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[expect.arrayContaining([expect.objectContaining(first), expect.objectContaining(second)])]])
})

it('仅本次新上传的文件跨页保留，取消勾选后不再提交', async () => {
    await render(true)
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    mocks.upload.mockResolvedValueOnce([second])
    mocks.list.mockResolvedValueOnce({ list: [first], total: 16 }).mockResolvedValueOnce({ list: [second], total: 16 })
    await upload(second.origin_name)
    wrapper.getComponent(ElPagination).vm.$emit('current-change', 2)
    await flushPromises()
    expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, article_attachable: 1 }))
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(1)
    expect(wrapper.find('.file-picker-pending').exists()).toBe(false)
    await wrapper.get('tbody input[type="checkbox"]').setValue(false)
    expect(confirm().attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('change')).toBeUndefined()
})

it('未上传时按当前页匹配父级已选值，翻页不提交上页手动勾选', async () => {
    await render(true)
    await wrapper.setProps({ modelValue: [second] })
    await wrapper.get('tbody input[type="checkbox"]').setValue(true)
    mocks.list.mockResolvedValueOnce({ list: [second], total: 16 })
    wrapper.getComponent(ElPagination).vm.$emit('current-change', 2)
    await flushPromises()
    expect(wrapper.findAll('tbody input:checked')).toHaveLength(1)
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[[expect.objectContaining(second)]]])
})

it('上传期间禁用确认，取消并重开后旧上传结果不会覆盖当前选择', async () => {
    await render()
    await wrapper.get('.file-picker-grid-card').trigger('click')
    let finish!: (rows: (typeof second)[]) => void
    mocks.upload.mockReturnValueOnce(
        new Promise((resolve) => {
            finish = resolve
        })
    )
    await upload(second.origin_name)
    expect(confirm().attributes('disabled')).toBeDefined()
    await cancel()
    await open()
    await wrapper.get('.file-picker-grid-card').trigger('click')
    expect(confirm().attributes('disabled')).toBeUndefined()
    let finishCurrent!: (rows: (typeof first)[]) => void
    mocks.upload.mockReturnValueOnce(
        new Promise((resolve) => {
            finishCurrent = resolve
        })
    )
    await upload(first.origin_name)
    finish([second])
    await flushPromises()
    expect(confirm().attributes('disabled')).toBeDefined()
    finishCurrent([first])
    await flushPromises()
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(first)]])
})

it('上传中拒绝点击、文件选择和拖入，保留在途批次和已上传的附件', async () => {
    await render(true)
    const third = { ...first, id: 3, uuid: 'c', origin_name: 'c.png' }
    const pending = Promise.withResolvers<(typeof third)[]>()
    mocks.upload.mockResolvedValueOnce([second]).mockReturnValueOnce(pending.promise).mockResolvedValue([first])
    await upload(second.origin_name)
    await upload(third.origin_name)
    const warning = vi.spyOn(ElMessage, 'warning')
    const click = vi.spyOn(wrapper.get<HTMLInputElement>('input[type="file"]').element, 'click')
    const dropzone = wrapper.get('.file-picker-dropzone')
    await wrapper.get('.file-picker-toolbar button:last-of-type').trigger('click')
    await dropzone.trigger('click')
    await upload(first.origin_name)
    await dropzone.trigger('drop', { dataTransfer: { files: [new File(['file'], first.origin_name)] } })
    await flushPromises()
    expect(click).not.toHaveBeenCalled()
    expect(warning.mock.calls).toEqual(Array(4).fill(['system.file.uploadInProgress']))
    expect(mocks.upload).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.file-picker-upload-name').text()).toBe(third.origin_name)
    expect(confirm().attributes('disabled')).toBeDefined()
    pending.resolve([third])
    await flushPromises()
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[[expect.objectContaining(second), expect.objectContaining(third)]]])
})

it('复用已命中但登记尚未完成时，点击确认或双击旧图片都不能提前提交', async () => {
    await render()
    const card = wrapper.get('.file-picker-grid-card')
    await card.trigger('click')
    let finish!: (rows: (typeof second)[]) => void
    mocks.upload.mockImplementationOnce((tasks: UploadTask[]) => {
        tasks[0].status = 'reuse'
        return new Promise((resolve) => {
            finish = resolve
        })
    })
    await upload(second.origin_name)
    expect(confirm().attributes('disabled')).toBeDefined()
    await confirm().trigger('click')
    await card.trigger('dblclick')
    expect(wrapper.emitted('change')).toBeUndefined()
    finish([second])
    await flushPromises()
    await confirm().trigger('click')
    expect(wrapper.emitted('change')).toEqual([[expect.objectContaining(second)]])
})
