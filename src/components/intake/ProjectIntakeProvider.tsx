import type { ReactNode } from 'react'
import type { StartProjectHandler } from '../types.ts'
import { ProjectIntakeContext } from './projectIntakeContext.ts'

export function ProjectIntakeProvider({
  value,
  children,
}: {
  value: StartProjectHandler
  children: ReactNode
}) {
  return <ProjectIntakeContext.Provider value={value}>{children}</ProjectIntakeContext.Provider>
}
