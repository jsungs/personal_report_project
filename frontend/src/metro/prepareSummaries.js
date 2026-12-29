import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { LINES } from './metroData'

const RETRY_WAIT = 30000 // 요약 서버가 꺼져 있거나 바쁠 때 다시 시도하기까지 (30초)

// 노선별 1번 역을 모두 넣은 뒤 2번, 3번 … 순서로 늘어놓음 (같은 기사는 한 번만)
export function summaryOrder(routes) {
  const longest = Math.max(0, ...LINES.map((c) => routes[c.name]?.length || 0))
  const ids = []
  for (let i = 0; i < longest; i++)
    for (const { name } of LINES)
      if (routes[name]?.[i]) ids.push(routes[name][i])
  return [...new Set(ids)]
}

// 노선도가 열려 있는 동안 보이는 기사의 AI 요약을 하나씩 미리 만든다.
// 돌려주는 값: { 기사번호: 요약 }
export function usePreparedSummaries(routes, active) {
  const [summaries, setSummaries] = useState({})
  const order = useRef([])
  const finished = useRef(new Set())
  const wake = useRef(null)
  const key = active ? summaryOrder(routes).join(',') : ''

  // 열차를 바꾸거나 새 기사가 들어오면 순서만 바꾸고, 만든 요약은 다시 요청하지 않음
  useEffect(() => {
    order.current = key ? key.split(',').map(Number) : []
    wake.current?.()
  }, [key])

  useEffect(() => {
    let stopped = false
    let timer
    let busy = false
    async function work() {
      if (busy) return
      busy = true
      clearTimeout(timer)
      while (!stopped) {
        const id = order.current.find((n) => !finished.current.has(n))
        if (!id) break
        try {
          const data = await api(
            '/api/articles/' + id + '/summary?background=true',
            { method: 'POST' },
          )
          finished.current.add(id)
          if (!stopped) setSummaries((old) => ({ ...old, [id]: data.summary }))
        } catch (error) {
          // 본문이 없는 기사처럼 다시 해도 안 되는 것은 건너뜀
          if ([404, 422, 502].includes(error.status)) finished.current.add(id)
          else {
            if (!stopped) timer = setTimeout(work, RETRY_WAIT)
            break
          }
        }
      }
      busy = false
    }
    wake.current = work
    work()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [])
  return summaries
}
