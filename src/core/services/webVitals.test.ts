import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCollectedVitals, startWebVitals, stopWebVitals, type VitalMetric } from './webVitals'

class FakePerformanceObserver implements PerformanceObserver {
  static supportedEntryTypes = [
    'largest-contentful-paint',
    'layout-shift',
    'event',
    'paint',
  ]

  static instances: FakePerformanceObserver[] = []

  readonly supportedEntryTypes = FakePerformanceObserver.supportedEntryTypes
  disconnected = false
  observedType = ''

  private callback: PerformanceObserverCallback

  constructor(callback: PerformanceObserverCallback) {
    this.callback = callback
    FakePerformanceObserver.instances.push(this)
  }

  observe(options?: PerformanceObserverInit): void {
    this.observedType = options?.type ?? ''
  }

  disconnect(): void {
    this.disconnected = true
  }

  takeRecords(): PerformanceEntry[] {
    return []
  }

  /** Dispara o callback manualmente nos testes. */
  emit(entries: PerformanceEntry[]): void {
    const list = {
      getEntries: () => entries,
      getEntriesByType: () => entries,
      getEntriesByName: () => entries,
    }
    this.callback(list as unknown as PerformanceObserverEntryList, this)
  }
}

function observerFor(type: string): FakePerformanceObserver {
  const observer = FakePerformanceObserver.instances.find((item) => item.observedType === type)
  if (!observer) throw new Error(`Observador "${type}" não registrado`)
  return observer
}

describe('webVitals', () => {
  beforeEach(() => {
    FakePerformanceObserver.instances = []
    vi.stubGlobal('PerformanceObserver', FakePerformanceObserver)
  })

  afterEach(() => {
    stopWebVitals()
    vi.unstubAllGlobals()
  })

  it('coleta o LCP e classifica a métrica', () => {
    const metrics: VitalMetric[] = []
    startWebVitals({ onMetric: (metric) => metrics.push(metric), report: false })

    observerFor('largest-contentful-paint').emit([{ startTime: 1200 } as PerformanceEntry])

    expect(metrics).toHaveLength(1)
    expect(metrics[0]).toMatchObject({ name: 'LCP', value: 1200, rating: 'good', poor: false })
    expect(getCollectedVitals()).toHaveLength(1)
  })

  it('acumula o CLS ignorando deslocamentos com input recente', () => {
    const metrics: VitalMetric[] = []
    startWebVitals({ onMetric: (metric) => metrics.push(metric), report: false })

    observerFor('layout-shift').emit([
      { value: 0.05, hadRecentInput: false } as unknown as PerformanceEntry,
      { value: 0.9, hadRecentInput: true } as unknown as PerformanceEntry,
    ])

    const cls = metrics.find((metric) => metric.name === 'CLS')
    expect(cls?.value).toBeCloseTo(0.05)
  })

  it('marca a métrica como ruim acima do limite', () => {
    const metrics: VitalMetric[] = []
    startWebVitals({ onMetric: (metric) => metrics.push(metric), report: false })

    observerFor('largest-contentful-paint').emit([{ startTime: 5000 } as PerformanceEntry])

    const lcp = metrics.find((metric) => metric.name === 'LCP')
    expect(lcp?.rating).toBe('poor')
    expect(lcp?.poor).toBe(true)
  })

  it('ignora observadores não suportados', () => {
    FakePerformanceObserver.supportedEntryTypes = []
    const metrics: VitalMetric[] = []
    startWebVitals({ onMetric: (metric) => metrics.push(metric), report: false })

    expect(metrics).toHaveLength(0)
  })

  it('é idempotente e pode ser reiniciado', () => {
    startWebVitals({ report: false })
    const first = FakePerformanceObserver.instances.length
    startWebVitals({ report: false })

    expect(FakePerformanceObserver.instances).toHaveLength(first)

    stopWebVitals()
    expect(getCollectedVitals()).toHaveLength(0)
    expect(FakePerformanceObserver.instances.every((item) => item.disconnected)).toBe(true)
  })
})
