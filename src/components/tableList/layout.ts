import type { InjectionKey, Ref } from 'vue'

export const compactTableKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('compactTable')
