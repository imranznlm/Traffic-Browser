/// <reference types="vite/client" />

import type { TrafficApi } from '@shared/types'

declare global {
  interface Window {
    traffic: TrafficApi
  }
}

export {}
