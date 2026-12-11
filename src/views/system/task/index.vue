<template>
    <div>
        <PageHeading :title="t('system.task.operationsTitle')" :description="activeTabDescription" />

        <el-tabs v-model="activeTab" class="xl-container xl-tabs xl-m-bottom-16">
            <el-tab-pane :label="t('system.task.definitionTab')" name="definition">
                <KeepAlive>
                    <TaskDefinitionPanel v-if="activeTab === 'definition'" key="definition" @triggered="handleTriggered" />
                </KeepAlive>
            </el-tab-pane>
            <el-tab-pane :label="t('system.task.runTab')" name="run">
                <KeepAlive>
                    <TaskRunPanel v-if="activeTab === 'run'" key="run" ref="runPanelRef" :active="activeTab === 'run'" />
                </KeepAlive>
            </el-tab-pane>
            <el-tab-pane :label="t('system.task.cronTab')" name="cron">
                <KeepAlive>
                    <CronStatePanel v-if="activeTab === 'cron'" key="cron" />
                </KeepAlive>
            </el-tab-pane>
            <el-tab-pane :label="t('system.task.incidents.title')" name="incidents">
                <KeepAlive>
                    <CronRecordIncidentPanel v-if="activeTab === 'incidents'" key="incidents" />
                </KeepAlive>
            </el-tab-pane>
        </el-tabs>
    </div>
</template>

<script setup lang="ts">
import PageHeading from '@/components/pageHeading/index.vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import TaskDefinitionPanel from '../components/TaskDefinitionPanel.vue'
import TaskRunPanel from '../components/TaskRunPanel.vue'
import CronStatePanel from '../components/CronStatePanel.vue'
import CronRecordIncidentPanel from '../components/CronRecordIncidentPanel.vue'

type TaskTab = 'definition' | 'run' | 'cron' | 'incidents'

const DEFAULT_TASK_TAB: TaskTab = 'definition'
const TASK_TABS: TaskTab[] = ['definition', 'run', 'cron', 'incidents']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const normalizeTaskTab = (value: unknown): TaskTab => {
    if (typeof value !== 'string') return DEFAULT_TASK_TAB
    return TASK_TABS.includes(value as TaskTab) ? (value as TaskTab) : DEFAULT_TASK_TAB
}

const activeTab = ref<TaskTab>(normalizeTaskTab(route.query.tab))
const runPanelRef = ref<InstanceType<typeof TaskRunPanel> | null>(null)
const activeTabDescription = computed(() => t(`system.task.tabDescriptions.${activeTab.value}`))

const syncTabToRoute = (tab: TaskTab) => {
    if (route.query.tab === tab) return
    const query = { ...route.query }
    if (route.query.tab === 'incidents') {
        delete query.phase
        delete query.start_time
        delete query.end_time
        delete query.task_code
    }
    if (tab !== 'run') delete query.run_id
    void router.replace({
        query: {
            ...query,
            tab,
        },
    })
}

const handleTriggered = () => {
    runPanelRef.value?.refresh?.()
}

watch(
    () => route.query.tab,
    (value) => {
        const nextTab = normalizeTaskTab(value)
        if (nextTab !== activeTab.value) {
            activeTab.value = nextTab
        }
    }
)

watch(
    activeTab,
    (tab) => {
        syncTabToRoute(tab)
    },
    { immediate: true }
)
</script>
