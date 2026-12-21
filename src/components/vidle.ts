import {
  h,
  nextTick,
  ref,
  defineComponent,
  type PropType,
  type Ref,
  onMounted,
  onBeforeUnmount,
} from 'vue-demi'

type ClearEvent = {
  type: string
  key: string | undefined
}

export default defineComponent({
  emits: ['idle', 'remind', 'refresh'],
  props: {
    duration: {
      type: Number,
      // default 5 minutes
      default: 60 * 5,
    },
    events: {
      type: Array as PropType<string[]>,
      default: (): string[] => ['mousemove', 'keypress'],
    },
    loop: {
      type: Boolean,
      default: false,
    },
    syncKey: {
      type: String,
      default: '',
    },
    reminders: {
      type: Array as PropType<number[]>,
      // array of seconds
      // emit "remind" event on each second
      default: (): number[] => [],
    },
    wait: {
      type: Number,
      default: 0,
    },
  },
  setup: (props, { emit }) => {
    const display: Ref<string> = ref('')
    const start: Ref<number> = ref(0)
    const counter: Ref<number | undefined> = ref(undefined)
    const diff: Ref<number> = ref(0)
    const minutes: Ref<string> = ref('')
    const seconds: Ref<string> = ref('')
    const broadcastChannel: Ref<BroadcastChannel | undefined> = ref(undefined)
    // true when the countdown has started (after "wait" seconds)
    const isStarted: Ref<boolean> = ref(false)
    // true when "idle" was emitted and the countdown is stopped
    const isIdle: Ref<boolean> = ref(false)

    const isSyncEnabled: boolean =
      props.syncKey.length > 0 &&
      typeof window !== 'undefined' &&
      'BroadcastChannel' in window

    const shouldRemind = () => {
      if (props.reminders.length > 0) {
        if (props.reminders.includes(diff.value)) {
          remind()
        }
      }
    }

    // The countdown is based on the wall clock, not on the number of
    // executed ticks. Browsers throttle or suspend timers when the page
    // is hidden (background tab, locked phone), so after the page is
    // resumed much more time than "duration" could have passed.
    const isOverdue = (): boolean =>
      isStarted.value &&
      !isIdle.value &&
      Date.now() - start.value >= props.duration * 1000

    const setDisplay = () => {
      // seconds left
      diff.value = props.duration - (((Date.now() - start.value) / 1000) | 0)

      if (diff.value < 0) {
        // more time than duration has passed, so there is nothing to remind
        diff.value = 0
      } else {
        shouldRemind()
      }

      // bitwise OR to handle parseInt
      const minute = (diff.value / 60) | 0
      const second = diff.value % 60 | 0

      minutes.value = `${minute < 10 ? '0' + minute : minute}`
      seconds.value = `${second < 10 ? '0' + second : second}`

      display.value = `${minutes.value}:${seconds.value}`
    }

    const countdown = () => {
      setDisplay()

      if (diff.value <= 0) {
        idle()
        if (props.loop) {
          // add second to start at the full duration
          // for instance 05:00, not 04:59
          start.value = Date.now() + 1000
        } else {
          isIdle.value = true
          clearInterval(counter.value)
        }
      }
    }

    // emit "idle" immediately if the time passed
    // when the timers were not running
    const checkOverdue = () => {
      if (isOverdue()) {
        countdown()
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkOverdue()
      }
    }

    const idle = () => {
      emit('idle')
    }

    const remind = () => {
      emit('remind')
    }

    const setTimer = () => {
      counter.value = window.setInterval(countdown, 1000)
    }

    const clearEvent = (event: Event) => {
      // activity after the time passed must not refresh the timer
      // in case when "idle" was not emitted yet
      if (isOverdue()) {
        countdown()
        return
      }
      const clearEvent: ClearEvent = {
        type: event.type,
        key: event instanceof KeyboardEvent ? event.key : undefined,
      }
      clearTimer(clearEvent)
      // clearEvent is called only in original tab when sync is on
      if (isSyncEnabled) {
        sendBroadcastEvent(clearEvent)
      }
    }

    const clearTimer = (clearEvent: ClearEvent) => {
      emit('refresh', clearEvent)
      clearInterval(counter.value)
      setDisplay()
      start.value = Date.now()
      diff.value = 0
      isIdle.value = false
      setTimer()
    }

    const sendBroadcastEvent = (event: ClearEvent) => {
      if (broadcastChannel.value !== undefined) {
        broadcastChannel.value.postMessage(event)
      }
    }

    const setBroadcastChannel = () => {
      broadcastChannel.value = new BroadcastChannel(props.syncKey)
      broadcastChannel.value.addEventListener(
        'message',
        (event: MessageEvent<ClearEvent>) => {
          clearTimer(event.data)
        },
      )
    }

    onMounted(() => {
      if (isSyncEnabled) {
        setBroadcastChannel()
      }
      setTimeout(() => {
        start.value = Date.now()
        isStarted.value = true
        setDisplay()
        nextTick(() => {
          setTimer()
          for (let i = props.events.length - 1; i >= 0; i -= 1) {
            window.addEventListener(props.events[i], clearEvent)
          }
          document.addEventListener('visibilitychange', onVisibilityChange)
          window.addEventListener('pageshow', checkOverdue)
        })
      }, props.wait * 1000)
    })

    onBeforeUnmount(() => {
      clearInterval(counter.value)
      for (let i = props.events.length - 1; i >= 0; i -= 1) {
        window.removeEventListener(props.events[i], clearEvent)
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pageshow', checkOverdue)
    })

    return {
      display,
    }
  },
  render() {
    return h(
      'div',
      {
        class: 'v-idle',
      },
      this.display,
    )
  },
})
