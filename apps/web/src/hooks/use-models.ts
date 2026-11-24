import { useEffect, useState } from 'react'
import { api } from '@/api/client'
import type { ModelInfo } from '@/lib/types'

export function useModels() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [error, setError] = useState<string>()

  useEffect(() => {
    api.models().then(setModels).catch((e: Error) => setError(e.message))
  }, [])

  return { models, error }
}
