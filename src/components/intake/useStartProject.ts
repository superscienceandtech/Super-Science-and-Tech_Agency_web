import { useContext } from 'react'
import { ProjectIntakeContext } from './projectIntakeContext.ts'

export function useStartProject() {
  const value = useContext(ProjectIntakeContext)
  if (!value) {
    throw new Error('useStartProject must be used inside ProjectIntakeProvider')
  }
  return value
}
