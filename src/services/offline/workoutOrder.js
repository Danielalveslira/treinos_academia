// PostgreSQL orders timestamptz by instant, with microsecond precision. Date.parse retains only
// milliseconds, so keep the remaining three digits separately. Current timestamps are safely
// within Number.MAX_SAFE_INTEGER when expressed as epoch microseconds.
export function timestampMicros(value) {
  const milliseconds = Date.parse(value)
  if (!Number.isFinite(milliseconds)) return 0 // legacy/corrupt cache rows remain indexable
  const fraction = String(value).match(/\.(\d{1,6})(?=Z$|[+-]\d{2}(?::?\d{2})?$)/i)?.[1]
  const microRemainder = fraction ? Number(fraction.padEnd(6, '0').slice(3)) : 0
  return milliseconds * 1000 + microRemainder
}

export const storedWorkout = (row) => ({
  ...row,
  sort_created_at: timestampMicros(row.created_at),
})

export function publicWorkout(row) {
  if (!row) return row
  const { sort_created_at: _sortKey, ...workout } = row
  return workout
}

export function workoutKey(row) {
  return [row.date, timestampMicros(row.created_at), row.id]
}

export function compareWorkoutKeys(a, b) {
  const left = workoutKey(a)
  const right = workoutKey(b)
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1
  }
  return 0
}

export const compareWorkoutsDescending = (a, b) => -compareWorkoutKeys(a, b)

export function validWorkoutCursor(cursor) {
  return Boolean(
    cursor &&
    /^\d{4}-\d{2}-\d{2}$/.test(cursor.date) &&
    typeof cursor.createdAt === 'string' &&
    Number.isFinite(Date.parse(cursor.createdAt)) &&
    typeof cursor.id === 'string' &&
    cursor.id.length > 0
  )
}

export const cursorFromWorkout = (row) => ({
  date: row.date,
  createdAt: row.created_at,
  id: row.id,
})
