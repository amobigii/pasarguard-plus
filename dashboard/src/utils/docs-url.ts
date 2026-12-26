import { DOCUMENTATION } from '@/constants/Project'

/** Every help link opens the project's README. */
export function getDocsUrl(_pagePath: string): string {
  return DOCUMENTATION
}
