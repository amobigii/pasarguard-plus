/** The API's `detail` text when there is one, otherwise the error itself. */
export const errorMessage = (error: unknown) => {
  const detail = (error as { data?: { detail?: unknown } }).data?.detail
  return typeof detail === 'string' ? detail : String((error as Error).message)
}
