import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { LocaleCode } from '@/types/i18n'

export type ThemeMode = 'light' | 'dark' | 'system'
export type WelcomeClockMode = 'digital' | 'analog'

export const useSettingStore = defineStore(
    'setting',
    () => {
        // ==================== State ====================
        const isCollapse = ref(false)
        const watermarkEnabled = ref(true)
        const watermarkContent = ref('X-L-Admin')
        const theme = ref<ThemeMode>('system')
        const locale = ref<LocaleCode>('zh-CN')
        const welcomeClockMode = ref<WelcomeClockMode>('digital')

        // ==================== Actions ====================
        const toggleCollapse = () => {
            isCollapse.value = !isCollapse.value
        }

        const updateWatermark = (content: string) => {
            watermarkContent.value = content
        }

        const toggleWatermark = (enabled: boolean) => {
            watermarkEnabled.value = enabled
        }

        const setTheme = (mode: ThemeMode) => {
            theme.value = mode
        }

        const setLocale = (value: LocaleCode) => {
            locale.value = value
        }

        return {
            isCollapse,
            watermarkEnabled,
            watermarkContent,
            theme,
            locale,
            welcomeClockMode,
            toggleCollapse,
            updateWatermark,
            toggleWatermark,
            setTheme,
            setLocale,
        }
    },
    {
        persist: {
            key: 'setting',
            storage: localStorage,
            pick: ['isCollapse', 'watermarkEnabled', 'watermarkContent', 'theme', 'locale', 'welcomeClockMode'],
        },
    }
)
