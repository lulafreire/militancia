import { addBreadcrumb, captureMessage } from '@/core/services/errorReporter'

/**
 * Coleta de Web Vitals (LCP, CLS, INP, FCP e TTFB) sem dependências externas,
 * usando apenas a Performance API do navegador.
 *
 * Os valores são enviados para o mesmo painel de observabilidade configurado em
 * `VITE_SENTRY_DSN` (mensagem com contexto) e ficam disponíveis localmente para
 * depuração.
 */

export type VitalName = 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB'

export interface VitalMetric {
  name: VitalName
  value: number
  /** `true` quando o valor é ruim conforme as metas do Google. */
  poor: boolean
  rating: 'good' | 'needs-improvement' | 'poor'
}

export interface WebVitalsOptions {
  /** Callback chamado a cada métrica coletada. */
  onMetric?: (metric: VitalMetric) => void
  /** Reporta a métrica no painel de observabilidade. */
  report?: boolean
}

// Metas de referência (Core Web Vitals) para cada métrica.
const THRESHOLDS: Record<VitalName, { good: number; poor: number }> = {
  LCP: { good: 2500, poor: 4000 },
  CLS: { good: 0.1, poor: 0.25 },
  INP: { good: 200, poor: 500 },
  FCP: { good: 1800, poor: 3000 },
  TTFB: { good: 800, poor: 1800 },
}

function rate(name: VitalName, value: number): VitalMetric['rating'] {
  const threshold = THRESHOLDS[name]
  if (value <= threshold.good) return 'good'
  if (value <= threshold.poor) return 'needs-improvement'
  return 'poor'
}

function buildMetric(name: VitalName, value: number): VitalMetric {
  const rating = rate(name, value)
  return { name, value, rating, poor: rating === 'poor' }
}

let started = false
const observers: PerformanceObserver[] = []
const collected = new Map<VitalName, VitalMetric>()

function supportsEntryTypes(types: string[]): boolean {
  if (typeof PerformanceObserver === 'undefined') return false
  const supported = (PerformanceObserver as unknown as { supportedEntryTypes?: string[] })
    .supportedEntryTypes
  if (!supported) return true
  return types.every((type) => supported.includes(type))
}

function observe(
  type: string,
  callback: (entries: PerformanceEntryList) => void,
  options?: PerformanceObserverInit,
): void {
  if (!supportsEntryTypes([type])) return
  try {
    const observer = new PerformanceObserver((list) => callback(list.getEntries()))
    observer.observe({ type, buffered: true, ...options })
    observers.push(observer)
  } catch {
    // Navegadores sem suporte a um observador específico são ignorados.
  }
}

function publish(metric: VitalMetric, options: WebVitalsOptions): void {
  collected.set(metric.name, metric)
  options.onMetric?.(metric)
  addBreadcrumb({
    category: 'web-vitals',
    message: `${metric.name} ${metric.rating}`,
    level: metric.poor ? 'warning' : 'info',
    data: { value: metric.value, rating: metric.rating },
  })
  if (options.report !== false) {
    void captureMessage(`Web vital ${metric.name}: ${metric.value}`, {
      metric: metric.name,
      value: metric.value,
      rating: metric.rating,
    })
  }
}

/** Inicia a coleta das Web Vitals. Idempotente. */
export function startWebVitals(options: WebVitalsOptions = {}): void {
  if (started) return
  started = true

  if (typeof window === 'undefined') return

  // Largest Contentful Paint
  observe('largest-contentful-paint', (entries) => {
    const entry = entries[entries.length - 1]
    if (entry) publish(buildMetric('LCP', entry.startTime), options)
  })

  // Layout Shift (acumulado)
  let clsValue = 0
  observe('layout-shift', (entries) => {
    for (const entry of entries) {
      const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number }
      if (shift.hadRecentInput) continue
      clsValue += shift.value ?? 0
    }
    publish(buildMetric('CLS', clsValue), options)
  })

  // Interaction to Next Paint
  observe('event', (entries) => {
    const entry = entries[entries.length - 1] as PerformanceEntry & { duration?: number }
    const duration = entry.duration ?? 0
    if (duration > 0) publish(buildMetric('INP', duration), options)
  }, { durationThreshold: 40 } as PerformanceObserverInit)

  // First Contentful Paint
  observe('paint', (entries) => {
    const entry = entries.find((item) => item.name === 'first-contentful-paint')
    if (entry) publish(buildMetric('FCP', entry.startTime), options)
  })

  // Time to First Byte (via Resource Timing)
  if (typeof performance.getEntriesByType === 'function') {
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (navigation && navigation.responseStart > 0) {
      publish(buildMetric('TTFB', navigation.responseStart), options)
    }
  }
}

/** Encerra os observadores (usado nos testes). */
export function stopWebVitals(): void {
  observers.forEach((observer) => observer.disconnect())
  observers.length = 0
  collected.clear()
  started = false
}

/** Métricas já coletadas nesta sessão. */
export function getCollectedVitals(): VitalMetric[] {
  return [...collected.values()]
}
