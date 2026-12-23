import type { AriaAttributes, HTMLAttributes } from 'vue'

// Vue 将未声明的原生属性和监听器透传给组件根节点。仅补充后台实际使用的属性，保留组件自身的 props 检查。
type RootAttributes = Pick<HTMLAttributes, 'title' | 'role' | 'tabindex' | 'onClick' | 'onSubmit' | 'onKeydown' | 'onKeyup' | 'onCompositionstart' | 'onCompositionend'>

declare module 'vue' {
    interface HTMLAttributes {
        [attribute: `data-${string}`]: string | number | boolean | undefined
        'element-loading-text'?: string
    }

    interface InputHTMLAttributes {
        webkitdirectory?: boolean | ''
        directory?: boolean | ''
    }

    interface ComponentCustomProps extends AriaAttributes, RootAttributes {
        id?: string | number
        dataTest?: string
        dataTestid?: string
    }
}
