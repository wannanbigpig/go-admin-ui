import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { ElDrawer, ElMessageBox } from 'element-plus'
import { describe, expect, it, vi } from 'vitest'
import type { FlowNode, FlowRow, UserOption } from '@/api/workflow'
import FlowEditor from './FlowEditor.vue'

const mocks = vi.hoisted(() => ({
    flowOptions: vi.fn(),
    getFlow: vi.fn(),
    saveFlow: vi.fn(),
    previewFlow: vi.fn(),
}))

vi.mock('@/api/workflow', () => ({ fieldTypes: [], ...mocks }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: () => true }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const Select = defineComponent({
    props: { modelValue: [Number, String, Array] },
    emits: ['update:modelValue', 'change'],
    setup(_props, { emit }) {
        const onChange = (event: Event) => {
            const option = (event.target as HTMLSelectElement).selectedOptions[0] as HTMLOptionElement & { _value?: string | number }
            const value = option._value ?? option.value
            emit('update:modelValue', value)
            emit('change', value)
        }
        return { onChange }
    },
    template: '<select :value="modelValue ?? \'\'" @change="onChange"><option value=""></option><slot /></select>',
})

const Option = defineComponent({ props: { value: [Number, String], label: String }, template: '<option :value="value">{{ label }}</option>' })
const FormItem = defineComponent({ props: { label: String }, template: '<label :data-field="label"><slot /></label>' })
const Button = defineComponent({ props: { disabled: Boolean }, template: '<button :disabled="disabled"><slot /></button>' })
const Slots = { template: '<div><slot /></div>' }

function personNode(deptId: number, userId: number, deptMode: FlowNode['dept_mode'] = 'fixed'): FlowNode {
    return { name: '审批', dept_mode: deptMode, dept_id: deptId, assignee_mode: 'person', user_id: userId, position_id: 0 }
}

async function mountEditor(users: UserOption[], nodes: FlowNode[], realDrawer = false) {
    const flow: FlowRow = {
        id: 3,
        name: '审批流程',
        code: 'test_flow',
        enabled: false,
        version: 1,
        is_preset: false,
        published_version_id: 0,
        draft: { department_ids: [], fields: [], nodes },
    }
    mocks.flowOptions.mockResolvedValue({ departments: [{ id: 10, name: '财务' }, { id: 20, name: '人事' }], positions: [{ id: 7, name: '审核岗' }], users })
    mocks.getFlow.mockResolvedValue(flow)
    mocks.saveFlow.mockImplementation(async (payload) => ({ ...flow, ...payload, version: 2 }))
    const wrapper = mount(FlowEditor, {
        props: { id: 3 },
        global: {
            components: { ElDrawer },
            stubs: {
                XlDrawer: realDrawer ? false : { template: '<div><slot /><slot name="footer" /></div>' },
                VueFlow: true,
                ElIcon: true,
                ElTabs: Slots,
                ElTabPane: Slots,
                ElForm: Slots,
                ElFormItem: FormItem,
                ElSelect: Select,
                ElOption: Option,
                ElButton: Button,
                ElAlert: true,
                ElTimeline: Slots,
                ElTimelineItem: Slots,
                ElCollapse: Slots,
                ElCollapseItem: Slots,
                ElSwitch: true,
                ElInput: true,
                ElEmpty: true,
            },
            directives: { loading: () => undefined },
        },
    })
    await flushPromises()
    return wrapper
}

describe('流程编辑草稿', () => {
    it('点关闭图标后取消放弃，抽屉仍显示修改；再次确认才能关闭', async () => {
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValueOnce('cancel').mockResolvedValueOnce('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        const wrapper = await mountEditor([], [personNode(10, 2)], true)
        try {
            await wrapper.get('[data-field="work.handlerDept"] select').setValue('20')
            const close = wrapper.get('.el-drawer__close-btn')
            await close.trigger('click')
            await flushPromises()
            expect(confirm).toHaveBeenCalledTimes(1)
            expect(wrapper.emitted('close')).toBeUndefined()
            expect(wrapper.get('.el-drawer').isVisible()).toBe(true)
            expect(wrapper.get<HTMLSelectElement>('[data-field="work.handlerDept"] select').element.value).toBe('20')
            await close.trigger('click')
            await flushPromises()
            expect(wrapper.emitted('close')).toHaveLength(1)
        } finally {
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it('保存后同部门旧模拟失效，并允许新版本立即发起模拟', async () => {
        let resolveOld!: (result: unknown) => void
        mocks.previewFlow.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveOld = resolve
            })
        )
        const wrapper = await mountEditor([], [personNode(10, 2)])
        try {
            const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!
            await button('work.preview').trigger('click')
            expect(mocks.previewFlow).toHaveBeenCalledWith(3, 10)
            await wrapper.get('[data-field="work.handlerDept"] select').setValue('20')
            await button('work.action.save').trigger('click')
            await flushPromises()
            expect(wrapper.emitted('changed')).toHaveLength(1)
            expect(button('work.preview').attributes('loading')).toBe('false')
            resolveOld({ ready: true, nodes: [{ name: '旧版审批' }] })
            await flushPromises()
            expect(wrapper.text()).not.toContain('旧版审批')
            mocks.previewFlow.mockResolvedValueOnce({ ready: true, nodes: [{ name: '新版审批' }] })
            await button('work.preview').trigger('click')
            await flushPromises()
            expect(wrapper.text()).toContain('新版审批')
        } finally {
            wrapper.unmount()
        }
    })
})

describe('流程编辑人员候选', () => {
    it('保持按部门和全部人员的去重顺序，切换部门及派单方式后仍清除旧选择', async () => {
        const wrapper = await mountEditor(
            [
                { id: 2, dept_id: 10, name: '财务旧名称' },
                { id: 4, dept_id: 20, name: '人事成员' },
                { id: 5, dept_id: 10, name: '财务成员' },
                { id: 2, dept_id: 10, name: '财务更新名称' },
                { id: 2, dept_id: 20, name: '人事更新名称' },
                { id: 6, dept_id: '10' as unknown as number, name: '不同类型的部门' },
            ],
            [personNode(10, 2), personNode(0, 5, 'applicant')]
        )
        const candidateFields = () => wrapper.findAll<HTMLSelectElement>('[data-field="work.person"] select')
        const candidateNames = (index: number) => candidateFields()[index].findAll('option').slice(1).map((option) => option.text())

        expect(candidateNames(0)).toEqual(['财务更新名称', '财务成员'])
        expect(candidateNames(1)).toEqual(['人事更新名称', '人事成员', '财务成员', '不同类型的部门'])
        expect(candidateFields()[0].element.value).toBe('2')

        await wrapper.get('[data-field="work.handlerDept"] select').setValue('20')
        expect(candidateNames(0)).toEqual(['人事成员', '人事更新名称'])
        expect(candidateFields()[0].element.value).toBe('')
        await candidateFields()[0].setValue('2')

        const dispatchMode = wrapper.findAll('[data-field="work.mode"] select')[0]
        await dispatchMode.setValue('position')
        expect(candidateFields()).toHaveLength(1)
        await wrapper.get('[data-field="work.position"] select').setValue('7')
        await dispatchMode.setValue('person')
        expect(candidateFields()[0].element.value).toBe('')

        await candidateFields()[0].setValue('4')
        const saveButton = wrapper.findAll('button').find((button) => button.text() === 'work.action.save')!
        await saveButton.trigger('click')
        await flushPromises()
        expect(mocks.saveFlow).toHaveBeenCalledWith({
            id: 3,
            version: 1,
            code: 'test_flow',
            name: '审批流程',
            draft: {
                department_ids: [],
                fields: [],
                nodes: [{ ...personNode(20, 4), backup_position_id: 0 }, personNode(0, 5, 'applicant')],
            },
        })
        wrapper.unmount()
    })
})
