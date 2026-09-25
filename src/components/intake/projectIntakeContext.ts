import { createContext } from 'react'
import type { StartProjectHandler } from '../types.ts'

export const ProjectIntakeContext = createContext<StartProjectHandler | null>(null)
